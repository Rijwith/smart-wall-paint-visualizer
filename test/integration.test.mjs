import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import sharp from 'sharp';

const base=process.env.STUDIO_TEST_URL;
async function request(path,{token,method='GET',data,image,owned=true,status=200}={}) {
 const headers={};
 if(token) headers.Authorization='Bearer '+token;
 if(image) {
  headers['Content-Type']='image/png';
  if(owned) headers['X-Image-Ownership']='confirmed';
 } else if(data) headers['Content-Type']='application/json';
 const result=await fetch(base+'/api'+path,{method,headers,body:image||(data?JSON.stringify(data):undefined)});
 assert.equal(result.status,status,path+' '+(result.status===status?'':await result.clone().text()));
 if(result.headers.get('content-type')?.includes('json')) return result.json();
 return result;
}
async function register() {
 return request('/auth/register',{method:'POST',data:{name:'Integration Test',email:randomUUID()+'@example.test',password:randomUUID(),role:'admin'}});
}

test('Private photos, design trials, favourites and session revocation',{skip:!base},async()=>{
 assert.equal((await request('/health')).ok,true);
 const {token,user}=await register();
 const other=(await register()).token;
 assert.equal(user.role,'user');
 await request('/admin/dashboard',{token,status:403});
 const image=await sharp({create:{width:16,height:16,channels:3,background:'#c9c3b5'}}).png().toBuffer();
 await request('/photos',{token,method:'POST',image,owned:false,status:400});
 await request('/photos',{token,method:'POST',image:Buffer.from('invalid image'),status:400});
 const {id}=await request('/photos',{token,method:'POST',image,status:201});
 await request('/photos/'+id,{status:401});
 await request('/photos/'+id,{token:other,status:404});
 const original=await request('/photos/'+id,{token});
 assert.equal(original.headers.get('content-type'),'image/jpeg');
 assert.equal((await sharp(Buffer.from(await original.arrayBuffer())).metadata()).width,16);
 const paint={wall:'living-room',lighting:false,brightness:.18,size:.04,color:'#9ca78d',secondary:'#dccdba',opacity:1,style:'dual',scale:48};
 const regions=[
  {...paint,mode:'polygon',points:[[.1,.1],[.8,.1],[.8,.8]]},
  {...paint,mode:'brush',points:[[.05,.1],[.05,.6]]}
 ];
 const data={photoId:id,name:'First trial',regions};
 await request('/projects',{token:other,method:'POST',data,status:404});
 const {_id}=await request('/projects',{token,method:'POST',data,status:201});
 await request('/projects/'+_id,{token:other,status:404});
 await request('/projects/'+_id,{token,method:'PUT',data:{...data,name:'Edited trial'}});
 const restored=await request('/projects/'+_id,{token});
 assert.equal(restored.name,'Edited trial');
 assert.deepEqual(restored.regions,regions);
 const copy=await request('/projects',{token,method:'POST',data:{...data,name:'Second trial'},status:201});
 assert.notEqual(copy._id,_id);
 await request('/projects/'+_id,{token,method:'DELETE',status:204});
 assert.equal((await request('/projects',{token})).length,1);
 await request('/photos/'+id,{token});
 const fav=await request('/favorites/colors/shade-5',{token,method:'PUT',data:{favorite:true}});
 assert.deepEqual(fav.user.favorites,['colors:shade-5']);
 await request('/feedback',{token,method:'POST',data:{rating:5},status:204});
 await request('/logout',{token,method:'POST',status:204});
 await request('/me',{token,status:401});
});

test('Admin catalog and account lifecycle',{skip:!base||!process.env.ADMIN_EMAIL||!process.env.ADMIN_PASSWORD},async()=>{
 const {token}=await request('/auth/login',{method:'POST',data:{email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD}});
 const data={name:'Smoke Test Shade',hex:'#b0c0b0',finish:'Matte',category:'Test',brand:'Studio'};
 await request('/admin/catalog/colors',{token,method:'POST',data,status:201});
 const color=(await request('/catalog')).colors.find(color=>color.name===data.name);
 assert.ok(color?.id);
 await request('/admin/catalog/colors/'+color.id,{token,method:'PUT',data:{...data,hex:'#c0b0c0'},status:204});
 assert.equal((await request('/catalog')).colors.find(item=>item.id===color.id).hex,'#c0b0c0');
 await request('/admin/catalog/colors/'+color.id,{token,method:'DELETE',status:204});
 const user=await register();
 await request('/admin/users/'+user.user.id,{token,method:'PATCH',data:{disabled:true},status:204});
 await request('/me',{token:user.token,status:401});
 await request('/admin/users/'+user.user.id,{token,method:'PATCH',data:{disabled:false},status:204});
 await request('/me',{token:user.token,status:401});
 const dashboard=await request('/admin/dashboard',{token});
 assert.ok(Number.isInteger(dashboard.saved));
 assert.ok(dashboard.users.some(item=>item._id===user.user.id));
 assert.ok(dashboard.users.every(item=>!Object.hasOwn(item,'password')));
});
