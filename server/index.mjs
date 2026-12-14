import express from 'express';
import helmet from 'helmet';
import {rateLimit} from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import {MongoClient, ObjectId, Binary} from 'mongodb';
import sharp from 'sharp';
import {z} from 'zod';
import {promisify} from 'node:util';
import {randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {resolve} from 'node:path';
import {colors,patterns} from './catalog.mjs';

const {MONGODB_URI,JWT_SECRET,ADMIN_EMAIL,ADMIN_PASSWORD}=process.env;
if (!MONGODB_URI || !JWT_SECRET || JWT_SECRET.length<32) throw new Error('Set MONGODB_URI and a JWT_SECRET of at least 32 characters.');
const client=await new MongoClient(MONGODB_URI,{serverSelectionTimeoutMS:8000}).connect();
const db=client.db(process.env.MONGODB_DB || 'wall_studio');
const users=db.collection('users'), photos=db.collection('photos'), projects=db.collection('projects');
const sessions=db.collection('sessions'), feedback=db.collection('feedback'), settings=db.collection('settings');
const palettes={colors:db.collection('colors'),patterns:db.collection('patterns')};
await Promise.all([
 users.createIndex({email:1},{unique:true}), projects.createIndex({owner:1,updatedAt:-1}),
 photos.createIndex({owner:1}), sessions.createIndex({owner:1,startedAt:-1}),
 ...Object.values(palettes).map(collection=>collection.createIndex({id:1},{unique:true}))
]);
const scryptAsync=promisify(scrypt);
async function hashPassword(password,salt=randomBytes(16).toString('hex')) {
 return salt+':'+(await scryptAsync(password,salt,64)).toString('hex');
}
const emailSchema=z.email().max(254).transform(value=>value.toLowerCase());
const passwordSchema=z.string().min(10).max(128);
if (ADMIN_EMAIL && ADMIN_PASSWORD) {
 const email=emailSchema.parse(ADMIN_EMAIL);
 const existing=await users.findOne({email});
 if (existing && existing.role!=='admin') throw new Error('Admin email is already registered as a user.');
 if (!existing) await users.insertOne({email,name:'Studio Administrator',password:await hashPassword(passwordSchema.parse(ADMIN_PASSWORD)),role:'admin',createdAt:new Date()});
}
for(const [key,items] of Object.entries({colors,patterns})) {
 const marker=await settings.findOne({_id:'seed-'+key});
 if (!marker) {
  await palettes[key].bulkWrite(items.map(item=>({updateOne:{filter:{id:item.id},update:{$setOnInsert:item},upsert:true}})));
  await settings.updateOne({_id:'seed-'+key},{$set:{done:true}},{upsert:true});
 }
}
const app=express();
if(process.env.TRUST_PROXY==='1') app.set('trust proxy',1);
app.use(helmet({contentSecurityPolicy:{directives:{'img-src':["'self'",'blob:','data:'],'style-src':["'self'","'unsafe-inline'"]}}}));
app.use('/api',rateLimit({windowMs:60_000,limit:180}));
app.use('/api',express.json({limit:'2mb'}));
const fail=(status,message)=>Object.assign(new Error(message),{status});
const id=(value)=>new ObjectId(z.string().regex(/^[a-f0-9]{24}$/i).parse(value));
const publicUser=({_id,name,email,role,favorites=[]})=>({id:_id,name,email,role,favorites});
const authLimit=rateLimit({windowMs:60_000,limit:12, message:{error:'Too many attempts. Try again in one minute.'}});
const sessionResponse=async(user,res)=>{
 const {insertedId}=await sessions.insertOne({owner:user._id,startedAt:new Date(),lastSeenAt:new Date()});
 const token=jwt.sign({sid:String(insertedId)},JWT_SECRET,{subject:String(user._id),expiresIn:'12h',algorithm:'HS256'});
 res.json({user:publicUser(user),token});
};
async function requireUser(req,res,next){
 let claims;
 try {claims=jwt.verify(req.get('Authorization')?.split(' ')[1]||'',JWT_SECRET,{algorithms:['HS256']});}
 catch {throw fail(401,'Please sign in.');}
 const user=await users.findOne({_id:id(claims.sub),disabled:{$ne:true}});
 const session=await sessions.findOne({_id:id(claims.sid),owner:id(claims.sub),endedAt:{$exists:false}});
 if(!user||!session) throw fail(401,'Please sign in.');
 req.user=user; req.session=session;
 await sessions.updateOne({_id:session._id},{$max:{lastSeenAt:new Date()}});
 next();
}
function requireAdmin(req,res,next){if(req.user.role!=='admin') throw fail(403,'Administrator access required.');next();}
app.get('/api/health',async(req,res)=>{await db.command({ping:1});res.json({ok:true});});
app.get('/api/catalog',async(req,res)=>res.json({
 colors:await palettes.colors.find({},{projection:{_id:0}}).toArray(),
 patterns:await palettes.patterns.find({},{projection:{_id:0}}).toArray(),
 settings:await getSettings()
}));
app.post('/api/auth/register',authLimit,async(req,res)=>{
 const {name,email,password}=z.object({name:z.string().trim().min(2).max(80),email:emailSchema,password:passwordSchema}).parse(req.body);
 const user={name,email,password:await hashPassword(password),role:'user',createdAt:new Date()};
 try {user._id=(await users.insertOne(user)).insertedId;} catch(e){if(e.code===11000) throw fail(409,'That email already has an account.');throw e;}
 await sessionResponse(user,res);
});
app.post('/api/auth/login',authLimit,async(req,res)=>{
 const {email,password}=z.object({email:emailSchema,password:z.string().max(128)}).parse(req.body);
 const user=await users.findOne({email});
 const stored=user?.password || '0'.repeat(32)+':'+ '0'.repeat(128);
 const attempt=await hashPassword(password,stored.split(':')[0]);
 if(!timingSafeEqual(Buffer.from(attempt),Buffer.from(stored))||!user||user.disabled) throw fail(401,'Email or password is incorrect.');
 await sessionResponse(user,res);
});
app.use('/api',requireUser);
app.get('/api/me',(req,res)=>res.json({user:publicUser(req.user)}));
app.put('/api/favorites/:type/:id',async(req,res)=>{
 const type=z.enum(['colors','patterns']).parse(req.params.type);
 const itemId=z.string().max(80).parse(req.params.id);
 const {favorite}=z.object({favorite:z.boolean()}).parse(req.body);
 const key=type+':'+itemId;
 if(favorite && !await palettes[type].findOne({id:itemId})) throw fail(404,'Catalog item not found.');
 await users.updateOne({_id:req.user._id},favorite?{$addToSet:{favorites:key}}:{$pull:{favorites:key}});
 const user=await users.findOne({_id:req.user._id});
 res.json({user:publicUser(user)});
});
app.post('/api/heartbeat',(req,res)=>res.sendStatus(204));
app.post('/api/logout',async(req,res)=>{await sessions.updateOne({_id:req.session._id},{$set:{endedAt:new Date()}});res.sendStatus(204);});
const configSchema=z.object({maxUploadMB:z.number().int().min(1).max(8),previewNotice:z.string().trim().min(10).max(240)});
async function getSettings(){
 const entry=await settings.findOne({_id:'studio'},{projection:{_id:0}});
 return entry || {maxUploadMB:8,previewNotice:'Actual paint may look different due to room lighting, screen calibration, and wall texture.'};
}
app.post('/api/photos',rateLimit({windowMs:60_000,limit:20}),express.raw({type:['image/jpeg','image/png'],limit:'8mb'}),async(req,res)=>{
 const config=await getSettings();
 if(req.get('X-Image-Ownership')!=='confirmed') throw fail(400,'Confirm that you own the room photo.');
 if(!Buffer.isBuffer(req.body)) throw fail(415,'Upload a JPG or PNG.');
 if(req.body.length>config.maxUploadMB*1024*1024) throw fail(413,'The photo is over the upload limit.');
 let image;
 try {
  const pipeline=sharp(req.body,{limitInputPixels:32_000_000});
  const meta=await pipeline.metadata();
  if(!['jpeg','png'].includes(meta.format)||meta.pages>1) throw new Error();
  image=await pipeline.rotate().resize({width:1800,height:1800,fit:'inside',withoutEnlargement:true}).flatten({background:'#ffffff'}).jpeg({quality:90}).toBuffer();
 }catch{throw fail(400,'Use a valid JPG or PNG of up to 32 megapixels.');}
 const {insertedId}=await photos.insertOne({owner:req.user._id,image:new Binary(image),createdAt:new Date()});
 res.status(201).json({id:insertedId});
});
app.get('/api/photos/:id',async(req,res)=>{
 const photo=await photos.findOne({_id:id(req.params.id),owner:req.user._id});
 if(!photo) throw fail(404,'Room photo not found.');
 res.set('Cache-Control','private, no-store').type('jpeg').send(Buffer.from(photo.image.value()));
});
const point=z.tuple([z.number().min(0).max(1),z.number().min(0).max(1)]);
const hex=z.string().regex(/^#[0-9a-f]{6}$/i);
const region=z.object({
 mode:z.enum(['brush','polygon','erase']),points:z.array(point).min(1).max(2500),
 size:z.number().min(.001).max(.3),color:hex,opacity:z.number().min(0).max(1),
 style:z.enum(['solid','dual','stripe','grid','arch']),secondary:hex,scale:z.number().int().min(12).max(200),
 brightness:z.number().min(-.4).max(.4).optional(),lighting:z.boolean().optional(),wall:z.string().min(1).max(80).optional(),colorId:z.string().max(80).optional(),patternId:z.string().max(80).optional(),
 finish:z.enum(['Matte','Satin','Gloss']).optional()
}).refine(value=>value.mode!=='polygon'||value.points.length>=3,'Draw at least three polygon points.');
const projectSchema=z.object({name:z.string().trim().min(1).max(100),photoId:z.string().length(24),regions:z.array(region).max(100)});
app.get('/api/projects',async(req,res)=>res.json(await projects.find({owner:req.user._id},{projection:{regions:0,owner:0}}).sort({updatedAt:-1}).limit(200).toArray()));
app.get('/api/projects/:id',async(req,res)=>{
 const project=await projects.findOne({_id:id(req.params.id),owner:req.user._id});
 if(!project) throw fail(404,'Design not found.');
 res.json(project);
});
async function projectInput(req){
 const data=projectSchema.parse(req.body);
 if(!await photos.findOne({_id:id(data.photoId),owner:req.user._id},{projection:{_id:1}})) throw fail(404,'Room photo not found.');
 return {...data,updatedAt:new Date()};
}
app.post('/api/projects',async(req,res)=>{
 const value=await projectInput(req);
 const {insertedId}=await projects.insertOne({...value,owner:req.user._id,createdAt:new Date()});
 res.status(201).json({_id:insertedId});
});
app.put('/api/projects/:id',async(req,res)=>{
 const value=await projectInput(req);
 const _id=id(req.params.id);
 if(!(await projects.updateOne({_id,owner:req.user._id},{$set:value})).matchedCount) throw fail(404,'Design not found.');
 res.json({_id});
});
app.delete('/api/projects/:id',async(req,res)=>{
 if(!(await projects.deleteOne({_id:id(req.params.id),owner:req.user._id})).deletedCount) throw fail(404,'Design not found.');
 res.sendStatus(204);
});
app.post('/api/feedback',async(req,res)=>{
 const {rating}=z.object({rating:z.number().int().min(1).max(5)}).parse(req.body);
 await feedback.updateOne({_id:req.session._id},{$set:{rating,owner:req.user._id,updatedAt:new Date()}},{upsert:true});
 res.sendStatus(204);
});
app.use('/api/admin',requireAdmin);
app.get('/api/admin/dashboard',async(req,res)=>{
 const [uploads,saved,activity,ratings,recentUsers,recentDesigns]=await Promise.all([
  photos.countDocuments(),projects.countDocuments(),
  sessions.aggregate([{$group:{_id:null,count:{$sum:1},average:{$avg:{$subtract:['$lastSeenAt','$startedAt']}}}}]).toArray(),
  feedback.aggregate([{$group:{_id:null,count:{$sum:1},average:{$avg:'$rating'}}}]).toArray(),
  users.aggregate([
   {$sort:{createdAt:-1}},{$limit:100},{$project:{password:0,favorites:0}},
   {$lookup:{from:'sessions',localField:'_id',foreignField:'owner',pipeline:[
    {$sort:{startedAt:-1}},{$limit:1},{$project:{lastSeenAt:1,_id:0}}
   ],as:'latestSession'}},
   {$set:{lastSeenAt:{$first:'$latestSession.lastSeenAt'}}},{$unset:'latestSession'}
  ]).toArray(),
  projects.find({},{projection:{regions:0}}).sort({updatedAt:-1}).limit(100).toArray()
 ]);
 res.json({uploads,saved,sessionSeconds:(activity[0]?.average||0)/1000,satisfaction:ratings[0]?.average??null,ratings:ratings[0]?.count||0,users:recentUsers,projects:recentDesigns});
});
app.patch('/api/admin/users/:id',async(req,res)=>{
 const {disabled}=z.object({disabled:z.boolean()}).parse(req.body);
 if(!(await users.updateOne({_id:id(req.params.id),role:'user'},{$set:{disabled}})).matchedCount) throw fail(404,'User account not found.');
 if(disabled) await sessions.updateMany({owner:id(req.params.id),endedAt:{$exists:false}},{$set:{endedAt:new Date()}});
 res.sendStatus(204);
});
const title=z.string().trim().min(1).max(80);
const schemas={
 colors:z.object({name:title,hex,brand:title,finish:z.enum(['Matte','Satin','Gloss']),category:title}),
 patterns:z.object({name:title,style:z.enum(['stripe','grid','arch']),scale:z.number().int().min(12).max(200),description:title})
};
app.put('/api/admin/settings',async(req,res)=>{await settings.updateOne({_id:'studio'},{$set:configSchema.parse(req.body)},{upsert:true});res.sendStatus(204);});
function catalogType(req){return z.enum(['colors','patterns']).parse(req.params.type);}
app.post('/api/admin/catalog/:type',async(req,res)=>{
 const type=catalogType(req);
 await palettes[type].insertOne({...schemas[type].parse(req.body),id:randomBytes(12).toString('hex')});
 res.sendStatus(201);
});
app.put('/api/admin/catalog/:type/:id',async(req,res)=>{
 const type=catalogType(req);
 if(!(await palettes[type].updateOne({id:req.params.id},{$set:schemas[type].parse(req.body)})).matchedCount) throw fail(404,'Catalog item not found.');
 res.sendStatus(204);
});
app.delete('/api/admin/catalog/:type/:id',async(req,res)=>{
 if(!(await palettes[catalogType(req)].deleteOne({id:req.params.id})).deletedCount) throw fail(404,'Catalog item not found.');
 res.sendStatus(204);
});
app.use('/api',(req,res)=>res.status(404).json({error:'Endpoint not found.'}));
const web=resolve('dist/studio/browser');
app.use(express.static(web));
app.get('/{*path}',(req,res)=>res.sendFile(resolve(web,'index.html')));
app.use((error,req,res,next)=>{
 const status=error instanceof z.ZodError?400:error.status||500;
 if(status>=500) console.error(error);
 res.status(status).json({error:error instanceof z.ZodError?error.issues.map(x=>x.message).join(' '):status>=500?'The service is temporarily unavailable.':error.message});
});
const server=app.listen(process.env.PORT||3000,()=>console.log('Smart Wall Studio listening'));
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>server.close(async()=>{await client.close();process.exit(0);}));
