import {containsPoint, sampleSurfaces} from './sample-surfaces';
import {ChangeDetectorRef, Component, ElementRef, ViewChild, inject, provideZonelessChangeDetection} from '@angular/core';
import {bootstrapApplication} from '@angular/platform-browser';
import {DatePipe, DecimalPipe} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {NavigationEnd, Router, RouterLink, RouterLinkActive, provideRouter} from '@angular/router';
import {Api} from './api';
import {Renderer, defaultPaint, Paint, Point, Region, Style} from './paint';
import {Dashboard, Pattern, Project, Settings, Shade, User} from './types';
import catalog from './catalog.json';

@Component({template:''})
class RouteMarker {}

@Component({
 selector:'wall-app',
 imports:[FormsModule,RouterLink,RouterLinkActive,DatePipe,DecimalPipe],
 templateUrl:'./app.html'
})
class Studio {
  private router = inject(Router);
  private changeDetector = inject(ChangeDetectorRef);
  private api = new Api();
  private renderer = new Renderer();
  private heroRenderer = new Renderer();
  private heroCanvas?: HTMLCanvasElement;
  private heroRegions: Region[] = [];
  heroDivider = .54;
  heroShadeId = 'shade-5';
  private image?: HTMLImageElement;
  private stroke?: Region;
  private opacityStart?: Region[];
  private frame = 0;
  private undoStack: Region[][] = [];
  private redoStack: Region[][] = [];
  private loadVersion = 0;
  private adminRefresh?: ReturnType<typeof setInterval>;
  @ViewChild('heroStage') set heroStage(ref: ElementRef<HTMLCanvasElement> | undefined) {
    this.heroCanvas=ref?.nativeElement;
    this.drawHero();
  }

  get heroShades() {
    return this.colors.filter(shade=>['shade-0','shade-3','shade-5','shade-8'].includes(shade.id ?? ''));
  }

  get heroShade(): Shade|undefined {
    return this.heroShades.find(shade=>shade.id===this.heroShadeId) ?? this.heroShades[0];
  }

  chooseHeroShade(shade: Shade) {
    this.heroShadeId=shade.id ?? '';
    this.refreshHeroPaint();
  }

  setHeroDivider(value: number) {
    this.heroDivider=value;
    this.drawHero();
  }

  private refreshHeroPaint() {
    this.heroRegions=[{...defaultPaint,color:this.heroShade?.hex ?? defaultPaint.color,wall:sampleSurfaces[0].id,
      mode:'polygon',size:.04,points:sampleSurfaces[0].points}];
    this.drawHero();
  }

  private drawHero() {
    if(this.heroCanvas) this.heroRenderer.draw(this.heroCanvas,this.heroRegions,this.heroDivider);
  }

  @ViewChild('stage') set stage(ref: ElementRef<HTMLCanvasElement> | undefined) {
    this.canvas = ref?.nativeElement;
    this.schedule();
  }
  canvas?: HTMLCanvasElement;
  route = this.router.url.split('?')[0];
  user?: User;
  ready = false;
  busy = false;
  error = '';
  notice = '';
  email = '';
  password = '';
  name = '';
  owned = false;
  file?: File;
  photoId = '';
  projectId = '';
  title = 'Sample Living Room';
  demo = true;
  studioOpen = false;
  browseFamily = 'All';
  tool: Region['mode']|'surface' = 'polygon';
  readonly sampleSurfaces = sampleSurfaces;
  cornerDraft?: Point[];
  private draggedCorner = -1;
  brushSize = .045;
  paint: Paint = {...defaultPaint, colorId:'shade-5'};
  points: Point[] = [];
  regions: Region[] = [];
  selected = -1;
  wall = 'wall-1';
  private comparePointer?: number;
  comparison = .5;
  showDivider = true;
  hasImage = false;
  colors = catalog.colors as Shade[];
  patterns = catalog.patterns as Pattern[];
  category = 'All';
  projects: Project[] = [];
  dashboard?: Dashboard;
  settings: Settings = {
    maxUploadMB:8,previewNotice:'Actual paint may look different due to room lighting, screen calibration, and wall texture.'
  };
  settingsDraft = {...this.settings};
  colorDraft: Shade = this.newShade();
  patternDraft: Pattern = this.newPattern();
  rating = 5;
  styles: {id: Style; label: string}[] = [{id:'solid',label:'Solid colour'},{id:'dual',label:'Dual tone'}];

  constructor() {
    this.router.events.subscribe(event=>{
      if(event instanceof NavigationEnd) this.enter(event.urlAfterRedirects.split('?')[0]);
    });
    void this.restore();
    void this.loadDemo().catch(e=>this.error=e.message);
    setInterval(()=>{
      if(this.user && document.visibilityState==='visible') void this.api.request('/heartbeat','POST').catch(e=>{
        if(e.status===401) this.expire();
      });
    }, 60000);
  }

  get showcaseColors() {
    if(this.browseFamily==='All') return this.colors.slice(0,8);
    if(this.browseFamily==='Favourites') return this.colors.filter(shade=>this.isFavorite('colors',shade.id));
    return this.colors.filter(shade=>shade.category===this.browseFamily);
  }

  openStudio(shade?: Shade) {
    if(shade) {
      this.category='All';
      this.useShade(shade);
      if(this.demo && this.tool==='surface') this.paintSample(sampleSurfaces[0].id);
      this.setView(0);
    }
    this.studioOpen=true;
    window.scrollTo(0,0);
  }

  openHome() {
    this.studioOpen=false;
    window.scrollTo(0,0);
  }

  get filteredColors() {
    if(this.category==='All') return this.colors;
    if(this.category==='Favourites') return this.colors.filter(color=>this.isFavorite('colors',color.id));
    return this.colors.filter(color=>color.category===this.category);
  }
  get categories() {return ['All',...new Set(this.colors.map(color=>color.category).filter(category=>!['All','Favourites'].includes(category))),...(this.user?['Favourites']:[])];}
  get activeShade() {return this.colors.find(shade=>shade.id===this.paint.colorId)?.name || this.paint.color.toUpperCase();}
  get canUndo() {return this.points.length>0 || this.undoStack.length>0;}
  get canRedo() {return this.redoStack.length>0;}

  private async restore() {
    try {
      if(this.api.token) this.user=(await this.api.request<{user:User}>('/me')).user;
    } catch(e) {
      if((e as {status?:number}).status===401) this.expire();
      else this.error=(e as Error).message;
    } finally {
      this.ready=true;
      this.enter(this.router.url.split('?')[0]);
    }
    await this.refreshCatalog().catch(()=>{ /* Built-in palette keeps the sample editor available. */ });
  }

  private enter(path: string) {
    if(this.adminRefresh) clearInterval(this.adminRefresh);
    if(this.route!==path) {this.notice=''; this.error='';}
    this.route=path;
    this.changeDetector.markForCheck();
    this.schedule();
    if(!this.ready) return;
    if(['/saved','/admin'].includes(path)&&!this.user) {
      void this.router.navigate(['/login'],{queryParams:{next:path}});
      return;
    }
    if(path==='/admin' && this.user?.role!=='admin') {
      void this.router.navigateByUrl('/');
      return;
    }
    if(path==='/saved') {
      void this.api.request<Project[]>('/projects').then(projects=>{
        if(this.route==='/saved' && this.user) this.projects=projects;
        this.changeDetector.markForCheck();
      }).catch(error=>this.showError(error));
    }
    if(path==='/admin') {
      this.settingsDraft={...this.settings};
      void this.refreshDashboard().catch(error=>this.showError(error));
      this.adminRefresh=setInterval(()=>void this.refreshDashboard().catch(()=>{}),15000);
    }
  }

  async run(task: ()=>Promise<unknown>) {
    if(this.busy) return;
    this.busy=true;
    this.error='';
    this.notice='';
    try {await task();}
    catch(e) {
      this.showError(e);
    }
    finally {
      this.busy=false;
      this.changeDetector.markForCheck();
    }
  }

  private showError(error: unknown) {
    if((error as {status?:number}).status===401 && this.api.token) this.expire();
    this.error=(error as Error).message;
    this.changeDetector.markForCheck();
  }

  private expire() {
    this.api.session('');
    this.user=undefined;
    if(this.category==='Favourites') this.category='All';
    if(this.browseFamily==='Favourites') this.browseFamily='All';
    this.projects=[];
    this.dashboard=undefined;
    if(!this.demo) void this.loadDemo().catch(()=>{});
    this.changeDetector.markForCheck();
    if(['/saved','/admin'].includes(this.route)) void this.router.navigateByUrl('/login');
  }

  async refreshCatalog() {
    const data=await this.api.request<{colors:Shade[]; patterns:Pattern[]; settings:Settings}>('/catalog');
    this.colors=data.colors;
    this.refreshHeroPaint();
    this.patterns=data.patterns;
    this.settings=data.settings;
    if(!this.categories.includes(this.category)) this.category='All';
    this.changeDetector.markForCheck();
  }

  async authenticate(register: boolean) {
    await this.run(async()=>{
      const result=await this.api.request<{user:User;token:string}>(register?'/auth/register':'/auth/login','POST',{
        email:this.email,password:this.password,name:this.name
      });
      this.api.session(result.token);
      this.user=result.user;
      this.password='';
      const next=this.router.parseUrl(this.router.url).queryParams['next'];
      await this.router.navigateByUrl(['/upload','/saved'].includes(next)?next:this.user.role==='admin'?'/admin':'/');
    });
  }

  async logout() {
    await this.run(async()=>{
      await this.api.request('/logout','POST');
      this.expire();
      await this.router.navigateByUrl('/');
    });
  }

  async loadDemo() {
    const paint={...defaultPaint,colorId:'shade-5'};
    await this.loadRoom('/room.jpg','Sample Living Room','',[
      {...paint,wall:sampleSurfaces[0].id,mode:'polygon',size:.04,points:sampleSurfaces[0].points}
    ],'',paint,true);
  }

  private async loadRoom(url: string, title: string, photoId: string, regions: Region[], projectId='', paint: Paint=defaultPaint, demo=false) {
    const version=++this.loadVersion;
    const next=new Image();
    next.src=url;
    await next.decode();
    if(version!==this.loadVersion) return;
    this.image=next;
    this.renderer.load(next);
    if(demo) {
      this.heroRenderer.load(next);
      this.refreshHeroPaint();
    }
    this.title=title;
    this.photoId=photoId;
    this.projectId=projectId;
    this.demo=demo;
    this.tool=demo?'surface':'polygon';
    this.cornerDraft=undefined;
    if(!demo) this.openStudio();
    this.regions=regions;
    this.points=[];
    this.stroke=undefined;
    this.undoStack=[];
    this.redoStack=[];
    this.selected=regions.findLastIndex(region=>region.mode!=='erase');
    this.wall=this.selected>=0?(regions[this.selected].wall ?? 'legacy-'+this.selected):'wall-1';
    if(this.selected>=0) this.selectRegion(this.selected);
    else this.paint={...paint};
    this.comparison=demo ? .5 : 0;
    this.showDivider=demo;
    this.hasImage=true;
    this.changeDetector.markForCheck();
    this.schedule();
  }

  chooseFile(event: Event) {
    this.file=(event.target as HTMLInputElement).files?.[0];
    this.error='';
  }

  async upload() {
    await this.run(async()=>{
      const file=this.file;
      if(!file || !this.owned) throw new Error('Choose a JPG or PNG and confirm that you own it.');
      if(!['image/jpeg','image/png'].includes(file.type) || file.size>this.settings.maxUploadMB*1024*1024)
        throw new Error('Choose a JPG or PNG within the upload limit.');
      const {id}=await this.api.request<{id:string}>('/photos','POST',file);
      await this.openPhoto(id,file.name.replace(/\.[^.]+$/,'').slice(0,100)||'My room',[]);
      this.file=undefined;
      this.owned=false;
      await this.router.navigateByUrl('/');
    });
  }

  private async openPhoto(id: string,title: string,regions: Region[],projectId='') {
    const blob=await this.api.request<Blob>('/photos/'+id);
    const url=URL.createObjectURL(blob);
    try {await this.loadRoom(url,title,id,regions,projectId);}
    finally {URL.revokeObjectURL(url);}
  }

  async openProject(id: string) {
    await this.run(async()=>{
      const project=await this.api.request<Project>('/projects/'+id);
      await this.openPhoto(project.photoId,project.name,project.regions,project._id);
      await this.router.navigateByUrl('/');
    });
  }

  async save(copy=false) {
    await this.run(async()=>{
      if(this.demo || !this.photoId) throw new Error('Upload your own room photo to save a design.');
      if(!this.title.trim()) throw new Error('Enter a design name.');
      const existing=copy?'':this.projectId;
      const result=await this.api.request<{_id:string}>('/projects'+(existing?'/'+existing:''),existing?'PUT':'POST',
        {name:this.title,photoId:this.photoId,regions:this.regions});
      this.projectId=result._id;
      this.notice=copy?'Saved as a new trial.':'Design saved.';
    });
  }

  async deleteProject(project: Project) {
    if(!confirm('Delete “'+project.name+'”?')) return;
    await this.run(async()=>{
      await this.api.request('/projects/'+project._id,'DELETE');
      this.projects=this.projects.filter(item=>item._id!==project._id);
      if(this.projectId===project._id) this.projectId='';
    });
  }

  download() {
    if(!this.image) return;
    const output=document.createElement('canvas');
    this.renderer.draw(output,this.regions,0);
    output.toBlob(blob=>{
      if(!blob) {this.error='The design could not be exported.';return;}
      const url=URL.createObjectURL(blob);
      const link=document.createElement('a');
      link.href=url;
      link.download=(this.title.trim()||'wall-design').replace(/[^\p{L}\p{N} _-]/gu,'-')+'.png';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    },'image/png');
  }

  schedule() {
    if(this.frame) return;
    this.frame=requestAnimationFrame(()=>{
      this.frame=0;
      if(!this.canvas) return;
      const layers=this.stroke?[...this.regions,this.stroke]:this.regions;
      const outline=this.cornerDraft?[...this.cornerDraft,this.cornerDraft[0]]:this.points;
      this.renderer.draw(this.canvas,layers,this.comparison,outline);
    });
  }

  setView(comparison: number, divider=false) {
    this.comparison=comparison;
    this.showDivider=divider;
    this.schedule();
  }

  setTool(tool: Region['mode']|'surface') {
    this.cancelCorners();
    this.tool=tool;
    this.points=[];
    this.stroke=undefined;
    this.schedule();
  }

  paintSample(surfaceId: string) {
    const surface=this.sampleSurfaces.find(item=>item.id===surfaceId);
    if(!this.demo || !surface) return;
    const index=this.regions.findIndex(region=>region.wall===surfaceId && region.mode!=='erase');
    if(index<0 && this.regions.length>=100) {this.error='Remove a selection before adding another.';return;}
    this.wall=surfaceId;
    this.selected=index;
    if(index>=0) this.applyPaint(this.paint);
    else this.addRegion({...this.paint,wall:surfaceId,mode:'polygon',size:this.brushSize,points:surface.points});
    this.setView(0);
  }

  get canEditCorners() {return this.regions[this.selected]?.mode==='polygon';}

  editCorners() {
    if(!this.canEditCorners) return;
    this.setTool('polygon');
    this.cornerDraft=this.regions[this.selected].points.slice();
    this.setView(0);
  }

  cancelCorners() {
    this.cornerDraft=undefined;
    this.draggedCorner=-1;
    this.schedule();
  }

  saveCorners() {
    if(!this.cornerDraft || !this.canEditCorners) return;
    const points=this.cornerDraft;
    this.change(this.regions.map((region,index)=>index===this.selected?{...region,points}:region));
    this.cancelCorners();
  }

  private localPoint(event: PointerEvent): Point {
    const rect=this.canvas!.getBoundingClientRect();
    const limit=(value: number)=>Math.max(0,Math.min(1,value));
    return [limit((event.clientX-rect.left)/rect.width),limit((event.clientY-rect.top)/rect.height)];
  }

  pointerDown(event: PointerEvent) {
    if(!this.canvas || !this.hasImage || event.button!==0 || this.stroke) return;
    const point=this.localPoint(event);
    if(this.cornerDraft) {
      this.draggedCorner=this.cornerDraft.findIndex(([x,y])=>Math.hypot(x-point[0],y-point[1])<.025);
      if(this.draggedCorner>=0) this.canvas.setPointerCapture(event.pointerId);
      return;
    }
    if(this.tool==='surface') {
      const surface=this.sampleSurfaces.find(item=>containsPoint(item.points,point));
      if(surface) this.paintSample(surface.id);
      return;
    }
    if(this.comparison>0) this.setView(0);
    if(this.tool==='polygon') {
      if(this.points.length>=3 && Math.hypot(this.points[0][0]-point[0],this.points[0][1]-point[1])<.018) {
        this.finishPolygon();
      } else if(this.points.length<2500) {
        this.points=[...this.points,point];
      }
    } else if(this.regions.length<100) {
      this.canvas.setPointerCapture(event.pointerId);
      this.stroke={...this.paint,wall:this.wall,mode:this.tool,size:this.brushSize,points:[point]};
    }
    this.schedule();
  }

  pointerMove(event: PointerEvent) {
    if(this.cornerDraft && this.draggedCorner>=0 && this.canvas?.hasPointerCapture(event.pointerId)) {
      this.cornerDraft[this.draggedCorner]=this.localPoint(event);
      this.schedule();
      return;
    }
    if(!this.stroke || !this.canvas?.hasPointerCapture(event.pointerId)) return;
    const point=this.localPoint(event);
    const last=this.stroke.points.at(-1)!;
    if(this.stroke.points.length<2500 && Math.hypot(last[0]-point[0],last[1]-point[1])>.0015) {
      this.stroke.points.push(point);
      this.schedule();
    }
  }

  pointerUp(event: PointerEvent) {
    this.draggedCorner=-1;
    if(!this.stroke || !this.canvas?.hasPointerCapture(event.pointerId)) return;
    this.addRegion(this.stroke);
    this.stroke=undefined;
    this.schedule();
  }

  pointerCancel() {
    this.draggedCorner=-1;
    this.stroke=undefined;
    this.schedule();
  }

  finishPolygon() {
    if(this.points.length<3) return;
    if(this.regions.length>=100) {this.error='This design has reached 100 selections. Remove a selection to add another.';return;}
    this.addRegion({...this.paint,wall:this.wall,mode:'polygon',size:this.brushSize,points:this.points});
    this.points=[];
    this.schedule();
  }

  private addRegion(region: Region) {
    const regions=this.regions.map((part,index)=>this.belongsToWall(part,index) && !part.wall?{...part,wall:this.wall}:part);
    this.change([...regions,region]);
    if(region.mode!=='erase') this.selected=this.regions.length-1;
  }

  private change(regions: Region[]) {
    this.undoStack.push(this.regions);
    if(this.undoStack.length>30) this.undoStack.shift();
    this.redoStack=[];
    this.regions=regions;
    this.schedule();
  }

  selectRegion(index: number, syncPaint=true) {
    this.cancelCorners();
    this.selected=index;
    const region=this.regions[index];
    if(syncPaint && region && region.mode!=='erase') {
      const {points,mode,size,wall,...paint}=region;
      this.wall=wall ?? 'legacy-'+index;
      this.paint=paint;
    }
  }

  deleteRegion() {
    if(this.selected<0) return;
    this.change(this.regions.filter((_,i)=>i!==this.selected));
    this.selectRegion(this.regions.findLastIndex(region=>region.mode!=='erase' && region.wall===this.wall));
  }

  get wallParts() {
    return this.regions.filter((region,index)=>this.belongsToWall(region,index)).length;
  }

  newWall() {
    this.commitOpacity();
    this.wall=crypto.randomUUID();
    this.selected=-1;
    this.setTool('polygon');
  }

  private belongsToWall(region: Region,index: number) {
    return region.mode!=='erase' && (region.wall ?? 'legacy-'+index)===this.wall;
  }

  dragCompare(event: PointerEvent) {
    const handle=event.currentTarget as HTMLElement;
    if(event.type==='pointerdown') {
      if(event.button!==0) return;
      this.comparePointer=event.pointerId;
      handle.setPointerCapture(event.pointerId);
    }
    if(this.comparePointer!==event.pointerId || !this.canvas) return;
    if(event.type==='pointerup' || event.type==='pointercancel') this.comparePointer=undefined;
    if(event.type!=='pointercancel') this.setView(this.localPoint(event)[0],true);
  }

  undo() {
    if(this.points.length) {this.points=this.points.slice(0,-1);this.schedule();return;}
    const last=this.undoStack.pop();
    if(!last) return;
    this.redoStack.push(this.regions);
    this.regions=last;
    this.selectRegion(this.regions.findLastIndex(region=>region.mode!=='erase'));
    this.schedule();
  }

  redo() {
    const next=this.redoStack.pop();
    if(!next) return;
    this.undoStack.push(this.regions);
    this.regions=next;
    this.selectRegion(this.regions.findLastIndex(region=>region.mode!=='erase'));
    this.schedule();
  }

  applyPaint(update: Partial<Paint>) {
    this.paint={...this.paint,...update};
    if(!this.wallParts) return;
    this.change(this.regions.map((region,index)=>this.belongsToWall(region,index)?{...region,...this.paint}:region));
    if(this.comparison===1) this.setView(0);
  }

  isFavorite(type: 'colors'|'patterns',id?: string) {
    return !!id && !!this.user?.favorites?.includes(type+':'+id);
  }

  async toggleFavorite(type: 'colors'|'patterns',id: string) {
    await this.run(async()=>{
      const {user}=await this.api.request<{user:User}>('/favorites/'+type+'/'+id,'PUT',{favorite:!this.isFavorite(type,id)});
      this.user=user;
    });
  }

  hasPattern(id: string) {return this.patterns.some(pattern=>pattern.id===id);}

  chooseEffect(id: string) {
    const pattern=this.patterns.find(item=>item.id===id);
    if(pattern) this.applyPaint({style:pattern.style,patternId:pattern.id,scale:pattern.scale});
    else if(id==='solid' || id==='dual') this.applyPaint({style:id,patternId:undefined});
  }

  previewOpacity(opacity: number) {
    this.paint={...this.paint,opacity};
    if(!this.wallParts) return;
    this.opacityStart ??= this.regions;
    this.regions=this.regions.map((region,index)=>this.belongsToWall(region,index)?{...region,opacity}:region);
    this.schedule();
  }

  commitOpacity() {
    if(!this.opacityStart) return;
    const final=this.regions;
    this.regions=this.opacityStart;
    this.opacityStart=undefined;
    this.change(final);
  }

  ownerEmail(id?: string) {return this.dashboard?.users.find(user=>user._id===id)?.email || id || 'Unknown account';}
  copyShade(shade: Shade) {return {...shade};}
  copyPattern(pattern: Pattern) {return {...pattern};}

  setPaintColor(update: Partial<Paint>) {
    if(this.demo && this.tool==='surface') this.paint={...this.paint,...update};
    else this.applyPaint(update);
  }

  useShade(shade: Shade) {
    this.setPaintColor({color:shade.hex,colorId:shade.id,finish:shade.finish});
  }

  async refreshDashboard() {
    this.dashboard=await this.api.request('/admin/dashboard');
    this.changeDetector.markForCheck();
  }

  async toggleUser(user: Dashboard['users'][number]) {
    await this.run(async()=>{
      await this.api.request('/admin/users/'+user._id,'PATCH',{disabled:!user.disabled});
      await this.refreshDashboard();
    });
  }

  newShade(): Shade {return {name:'',hex:'#9CA78D',brand:'Studio Palette',category:'Earthy',finish:'Matte'};}
  newPattern(): Pattern {return {name:'',style:'stripe',scale:48,description:''};}
  async saveCatalog(type: 'colors'|'patterns',draft: Shade|Pattern) {
    await this.run(async()=>{
      await this.api.request('/admin/catalog/'+type+(draft.id?'/'+draft.id:''),draft.id?'PUT':'POST',draft);
      await this.refreshCatalog();
      if(type==='colors') this.colorDraft=this.newShade(); else this.patternDraft=this.newPattern();
      this.notice='Catalog updated.';
    });
  }

  async removeCatalog(type: 'colors'|'patterns',item: Shade|Pattern) {
    if(!confirm('Remove “'+item.name+'” from the catalog?')) return;
    await this.run(async()=>{
      await this.api.request('/admin/catalog/'+type+'/'+item.id,'DELETE');
      await this.refreshCatalog();
      if(type==='colors' && this.colorDraft.id===item.id) this.colorDraft=this.newShade();
      if(type==='patterns' && this.patternDraft.id===item.id) this.patternDraft=this.newPattern();
      this.notice='Catalog item removed.';
    });
  }

  async saveSettings() {
    await this.run(async()=>{
      await this.api.request('/admin/settings','PUT',this.settingsDraft);
      await this.refreshCatalog();
      this.notice='Settings saved.';
    });
  }

  async sendFeedback() {
    await this.run(async()=>{
      await this.api.request('/feedback','POST',{rating:this.rating});
      this.notice='Thanks for rating your experience.';
    });
  }
}
bootstrapApplication(Studio,{providers:[
  provideZonelessChangeDetection(),
  provideRouter(['','upload','saved','login','register','admin','guide'].map(path=>({path,component:RouteMarker})).concat([{path:'**',component:RouteMarker}]))
]}).catch(console.error);
