import {profiles,pixelBudget} from './fidelity.js'
import {showPlates} from './plates.js'
import {warmDevice,loaderProgress} from './warmup.js'
import {Journey} from './journey.js'
import {FramePacer,frameRates} from './pacing.js'
import {nextScale,resolutionPlan,WorkTimer} from './driving-resolution.js'
import {stillSamples} from './lens.js'
import {impactRate,captureImpact,wreckDuration} from './incident.js'
import {designFor,normalizedPaint} from './livery.js'
import {SectorBook} from './sectors.js'
import {Trial} from './trial.js'
import {climate} from './climate.js'
import {Renderer} from './renderer.js'
import {Drive,TICK} from './drive.js'
import {lineup,colours,paint} from './motor.js'
import {clamp,tunnelShade,sections,setCourse,courseStageLen} from './route.js'
import {Input} from './input.js'
import {HUD} from './hud.js'
import {Menu} from './menu.js'
import {Duo} from './duo.js'
import {AudioDirector,tracks} from './audio.js'
import {MAPS,mapById} from './maps.js'
import {SkillBook} from './skills.js'
import {grantTurbo} from './turbo.js'
import {Party} from './party.js'
import {getPartyComparison} from './split.js'

const params=new URLSearchParams(location.search)
const staging=params.get('test')==='1'
const canvas=document.getElementById('world')
const loader=document.getElementById('load')
const saveKey='veloce-save-v1'
function settings(){
  const rm=matchMedia('(prefers-reduced-motion: reduce)').matches
  const p={
    sky:0,weather:0,layout:0,difficulty:0,camera:0,car:0,assist:0,gearbox:0,quality:0,dynamic:true,frameLimit:0,traffic:true,hands:true,imperial:true,vibration:false,
    cinematic:!rm,motion:!rm,reduceMotion:rm,
    racingLine:true,autoBrake:false,steerAssist:false,highContrast:false,colorblind:0,textScale:0,
    mapId:MAPS[0].id,
    steering:0,reach:1,controlSize:1,contrast:1,leftPedals:false,
    muted:false,track:0,rival:0,sfx:.8,music:.38,fps:false,best:0,paints:lineup.map(c=>c.tint),designs:lineup.map(c=>designFor(c.defaultDesign))
  }
  if(staging)return p
  let data
  try{data=JSON.parse(localStorage.getItem(saveKey))}catch{}
  if(!data)return p
  const caps={steering:1,reach:2,controlSize:2,contrast:2,colorblind:2,textScale:2,layout:1,difficulty:1,sky:3,weather:3,car:lineup.length-1,assist:1,gearbox:1,camera:4,quality:profiles.length-1,frameLimit:frameRates.length-1,rival:2,track:tracks.length-1}
  for(const key in p){
    const value=data[key]
    if(typeof value==='boolean'&&typeof p[key]==='boolean')p[key]=value
    if(typeof value==='string'&&key==='mapId'){
      const chosen=mapById(value)
      p.mapId=chosen.noDefaultSpawn?MAPS[0].id:chosen.id
    }
    if(typeof p[key]==='number'&&Number.isFinite(value)){
      if(key in caps)p[key]=clamp(Math.round(value),0,caps[key])
      else p[key]=clamp(value,0,key==='best'?1e6:1)
    }
  }
  p.paints=p.paints.map((col,i)=>normalizedPaint(colours,col,data.paints?.[i]))
  p.designs=lineup.map((c,i)=>designFor(data.designs?.[i]??c.defaultDesign))
  return p
}
function fatal(e){
  console.error(e)
  loader.hidden=false;loader.className='error'
  document.getElementById('loadMessage').textContent=/webgl|context/i.test(e?.message)?
    'WebGL 2 is unavailable. Enable graphics acceleration in your browser and refresh this page.':
    'The game could not load. '+(e?.message||'Please check the game files and refresh.')
}
export class Strada {
  constructor(){
    this.prefs=settings()
    this.pacer=new FramePacer()
    this.hud=new HUD(name=>this.action(name))
    this.state=new Drive((type,data)=>this.event(type,data))
    this.trial=new Trial()
    this.sectors=new SectorBook(staging)
    this.journey=new Journey(staging)
    this.audio=new AudioDirector(this.prefs)
    this.audio.onTrack=id=>{
      this.save()
      if(!this.menu.page)this.hud.toast('Now playing   /   '+tracks[id],3)
    }
    this.input=new Input(this)
    this.menu=new Menu(this)
    this.duo=new Duo(this,staging)
    this.skills=new SkillBook(staging)
    this.party=new Party(this,staging)
    this.activeMap=mapById(this.prefs.mapId)
    setCourse(this.activeMap.id==='test-site'?'test-site':'passo')
    this.state.courseStart=this.activeMap.start
    this.state.courseEnd=this.activeMap.end
    this.state.courseStage=courseStageLen()
    this.hideHud=false
    this.record=false
    this.fps=0
    this.reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
    this.still=true;this.samples=0;this.saving=false
    this.step=0
    this.last=0;this.lastDraw=0;this.autoScale=.74;this.cooldown=0
    this.resetStats()
    this.frame=this.frame.bind(this)
    this.dirty=true
  }
  async prepare(){
    const report=loaderProgress(loader,document.getElementById('loadMessage'),!!window.__stradaFiles)
    report(0,'Opening the route')
    const game=this.game=new Renderer(canvas,v=>report(.54*v,v<.49?'Loading the landscape':'Preparing the road'))
    await Promise.all([game.prepare(this.prefs.quality,()=>{game.force=true;this.invalidate()}),this.trial.prepare(this.prefs.best,staging)])
    this.hud.chart.attach(game)
    this.workTimer=new WorkTimer(game.r.getContext())
    const sample=this.audio.surfaceMaps(game.rig.u,game.r,game.funivia?.run)
      .then(()=>{this.state.sampleWater=game.trails.sample=this.audio.sonic.water})
    if(this.prefs.car)await this.select(this.prefs.car)
    else this.applyDesign()
    this.applyPrefs()
    this.state.reset(this.activeMap?.start??0)
    this.journey.begin(this.state)
    report(.55,'Preparing the light')
    await Promise.all([sample,warmDevice(game,(v,stage)=>report(.55+.4*v,stage),this.prefs.camera===4)])
    report(.97,'Ready at Lago di Sera')
    game.draw(this.state,0,null,true)
    this.samples=1;this.dirty=false
    this.hud.update(this.state,performance.now(),0)
    report(1,'Ready at Lago di Sera')
    this.hud.root.hidden=staging&&!params.has('hud')
    if(staging)loader.hidden=true
    else{
      loader.classList.add('done')
      setTimeout(()=>loader.hidden=true,470)
    }
    this.ready=true
    this.duo.ready()
    this.party.ready()
    if(staging||import.meta.env.DEV||params.has('diagnostics')){
      Object.assign(window,{game,state:this.state,app:this,ready:true})
      if(staging)this.installStudio()
    }
    if(!staging)requestAnimationFrame(this.frame)
    const checkpoint=()=>this.state.pair?this.duo.checkpoint():this.journey.checkpoint(this.state,true)
    addEventListener('pagehide',checkpoint)
    addEventListener('resize',()=>{this.plan=null;this.quality();game.resize();this.invalidate()})
    document.addEventListener('fullscreenchange',()=>{
      if(this.menu.page==='settings')this.menu.build()
    })
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden)checkpoint()
      if(document.hidden&&this.state.started&&!this.menu.page&&!staging)this.menu.show('pause')
      this.audio.sleep(document.hidden)
      this.last=0
      this.clearInput()
      this.invalidate()
    })
    canvas.addEventListener('webglcontextlost',event=>{
      event.preventDefault()
      this.lost=true
      this.audio.sleep(true)
      if(!this.menu.page)this.menu.show('pause')
      loader.hidden=false;loader.className='error'
      document.getElementById('loadMessage').textContent='Graphics paused. Waiting for the browser to restore WebGL.'
    })
    canvas.addEventListener('webglcontextrestored',()=>{
      game.force=true
      this.workTimer=new WorkTimer(game.r.getContext())
      this.lost=false;this.last=0
      this.audio.sleep(false)
      loader.hidden=true
      this.invalidate()
    })
  }
  installStudio(){
    const g=this.game,s=this.state
    g.scale=1;g.nature.density=1;g.resize()
    window.show=(d=0,style='afternoon',view=0,orb=null,l=1.38)=>{
      s.select(g.car.data.id)
      s.weather=g.rig.weather
      s.reset(d);s.l=l;s.lamps=tunnelShade(d)
      g.rig.style=style;g.camIndex=view
      this.hud.updatePrefs({...this.prefs,camera:view})
      g.force=true
      g.draw(s,0,orb)
      g.draw(s,0,orb)
      for(let i=1;i<Math.min(8,Number(params.get('samples')));i++)g.refine(s,i)
      this.hud.nextMap=0
      if(!this.hud.root.hidden)this.hud.update(s,performance.now(),0)
    }
    window.show()
  }
  save(){
    if(!staging)try{localStorage.setItem(saveKey,JSON.stringify(this.prefs))}catch{}
  }
  invalidate(){this.dirty=true}
  clearInput(){this.pacer.reset();this.input.clear();this.state.request=0;this.step=0;this.last=0;this.resetStats()}
  resetStats(){this.stats={start:0,count:0,steady:0,seconds:0,fast:0,lag:0}}
  restart(distance=0,mode=this.state.mode){
    const map=this.activeMap||MAPS[0]
    this.state.difficulty=this.prefs.difficulty
    this.state.courseStart=map.start
    this.state.courseEnd=map.end
    this.state.courseStage=courseStageLen()
    const startAt=distance>0?distance:map.start
    this.state.reset(startAt,mode)
    this.skills?.resetChain()
    this.journey.begin(this.state)
    this.trial.start(this.state)
    this.sectors.result=null
    this.record=false
    this.game.crashes.reset()
    this.hud.peer('')
    this.hud.expire(Infinity)
    this.game.trails.reset()
    this.game.leaves.reset()
    this.game.cockpit.repair?.()
    this.game.force=true
    this.hud.nextMap=0
    this.audio.bird=3
    this.menu.close()
    this.applyPrefs()
  }
  async select(id){
    if(id===this.state.carId||(this.state.competing||this.state.racing)&&this.state.started)return
    await this.game.changeCar(id,this.prefs.paints[id])
    this.state.select(id)
    this.prefs.car=id
    this.applyDesign()
    this.party?.net?.updateSelf(this.party.myCard)
    this.save()
    this.invalidate()
  }
  selectMap(id,launchMode=null){
    const m=mapById(id)
    const course=m.id==='test-site'?'test-site':'passo'
    setCourse(course)
    this.game?.setCourse?.(course)
    this.hud?.chart?.resetCourse?.()
    this.activeMap=m
    this.prefs.mapId=m.id
    this.prefs.sky=m.sky
    this.prefs.weather=m.weather
    this.state.courseStart=m.start
    this.state.courseEnd=m.end
    this.state.courseStage=courseStageLen()
    this.save()
    if(launchMode)this.restart(m.start,launchMode)
    else this.applyPrefs()
  }
  applyDesign(){
    const id=this.state.carId
    this.game.car.setPaint(this.prefs.paints[id])
    this.state.railPaint=paint(this.prefs.paints[id]).toArray()
    this.game.car.setDesign(this.prefs.designs[id])
  }
  setPaint(){
    this.applyDesign()
    this.save()
    this.invalidate()
  }
  quality(){
    const g=this.game,q=this.prefs.quality
    const rawRate=frameRates[this.prefs.frameLimit]||60
    const rate=rawRate>75?75:rawRate
    if(!this.plan||q!==this.plan.profile||rate!==this.plan.rate){
      g.images?.select(q)
      this.plan=resolutionPlan(profiles[q],g.canvas.clientWidth,g.canvas.clientHeight,devicePixelRatio,rate)
      Object.assign(this.plan,{profile:q,rate})
      this.autoScale=this.plan.initial
      this.cooldown=0
    }
    const {view,scale,mirrorScale,driving}=pixelBudget(q,this.autoScale,this.still,this.prefs.dynamic)
    if(g.view!==view||g.scale!==scale||g.mirrorScale!==mirrorScale||g.adaptive!==driving){
      this.workTimer?.reset()
      g.setFidelity(view,scale,mirrorScale,driving)
    }
  }
  applyPrefs(){
    const p=this.prefs,g=this.game,s=this.state
    const light=s.pair&&this.duo.setup||this.party?.inSession&&this.party.settings||p
    const style=['journey','afternoon','sunset','night'][light.sky]||'journey'
    if(g.rig.style!==style||g.rig.weather!==light.weather)g.force=true
    s.weather=g.rig.weather=light.weather
    climate(s,light.weather,s.d)
    g.rig.style=style
    g.camIndex=p.camera;g.motion=p.motion&&!p.reduceMotion
    g.racingLine=!!p.racingLine
    g.colorblind=p.colorblind||0
    g.reducedMotion=!!p.reduceMotion
    s.autoBrake=!!p.autoBrake
    s.steerAssist=!!p.steerAssist
    document.documentElement.classList.toggle('highContrast',!!p.highContrast)
    document.documentElement.dataset.cb=p.colorblind||0
    document.documentElement.dataset.textScale=p.textScale||0
    if(s.pair||!p.cinematic||p.reduceMotion||this.reducedMotion.matches)s.incident=null
    g.cockpit.imperial=!!p.imperial
    g.cockpit.hands=p.hands
    this.quality()
    s.assist=p.assist?'sport':'tour'
    s.manual=p.gearbox===1
    if(!s.manual)s.request=0
    if(!s.competing)s.difficulty=p.difficulty
    s.trafficEnabled=p.traffic&&!s.racing&&!s.competing&&!s.pair&&!(this.party?.inSession&&this.party.settings.mode==='race')
    s.updateTraffic(0)
    this.trial.show(s,p.rival)
    this.audio.apply()
    this.hud.updatePrefs(p)
    this.hud.nextMap=0
    this.save()
    this.invalidate()
  }
  async fullscreen(){
    try{
      if(document.fullscreenElement)await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }catch{this.hud.toast('Fullscreen is unavailable in this browser')}
    this.invalidate()
  }
  async photo(){
    if(this.saving||this.lost||this.menu.page!=='photo')return
    const {state:s,game:g}=this
    const orbit=this.menu.orbit
    const button=this.menu.root.querySelector('[data-action="download"]')
    const label=button?.innerHTML
    const name=sections[Math.min(5,s.sector)].name
    const pixels=matchMedia('(pointer:coarse)').matches?2073600:3686400
    this.saving=true
    if(button){button.disabled=true;button.textContent='Exposing…'}
    try{
      g.resize(pixels)
      g.draw(s,s.time,{...orbit},true)
      // One GPU submission per refresh keeps large captures responsive.
      for(let i=1;i<stillSamples(orbit,true);i++){
        await new Promise(resolve=>requestAnimationFrame(resolve))
        if(this.lost||this.menu.page!=='photo'||this.menu.orbit!==orbit||g.force)return
        g.refine(s,i)
      }
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
      if(!blob)throw new Error('Empty image')
      const a=document.createElement('a')
      a.href=URL.createObjectURL(blob)
      a.download='Strada - '+name+' - '+Date.now()+'.png'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),3000)
    }catch(error){
      console.warn('Photo unavailable',error)
      this.hud.toast('Could not save this photo')
    }finally{
      if(button){button.disabled=false;button.innerHTML=label}
      this.saving=false
      if(!this.lost)g.resize()
      this.invalidate()
    }
  }
  action(name){
    if(!this.ready||this.menu.page)return
    const s=this.state,p=this.prefs
    if(name==='pause'||name==='photo'){
      this.audio.cue('confirm')
      this.menu.show(name)
    }
    if(name==='sound'){
      p.muted=!p.muted
      this.applyPrefs()
      this.audio.cue('tap')
    }
    if(name==='hud'){
      this.hideHud=!this.hideHud
      this.hud.root.hidden=this.hideHud
      this.hud.nextMap=0
    }
    if(name==='recover')s.recover()
    if(name==='upshift'||name==='downshift')s.paddle(name==='upshift'?1:-1)
    if(name==='pilot'){
      if(s.competing)this.hud.toast('Cruise is off during races')
      else if(s.racing)this.hud.toast('Cruise is off during time trials')
      else s.toggleCruise()
    }
    if(name==='camera'){
      if(s.wrecked&&s.incident){s.incident=null;this.invalidate();return}
      p.camera=(p.camera+1)%5
      this.applyPrefs()
    }
    if(name==='next'){
      p.muted=false
      if(!p.music)p.music=.38
      this.audio.switchTrack((p.track+1)%tracks.length)
      this.applyPrefs()
    }
    if(name==='full')this.fullscreen()
    if(name==='line'){
      p.racingLine=!p.racingLine
      this.applyPrefs()
      this.hud.toast(p.racingLine?'Racing line ON':'Racing line OFF',1.5)
    }
    if(name==='party'){
      this.audio.cue('confirm')
      this.menu.show('party')
    }
    this.invalidate()
  }
  event(type,data){
    const {state:s,hud,game:g}=this
    this.audio.cue(type,data)
    if(type==='blowout')this.input.feedback.blowout()
    if(type==='impact'){
      hud.expire(Infinity)
      if(data.critical)s.incident=captureImpact(s,data,!s.pair&&this.prefs.cinematic&&!this.reducedMotion.matches)
      this.input.feedback.impact(data)
      g.crashes.impact(data)
      g.cockpit.impact?.(data)
      if(data.penalty>0)hud.toast('Impact   +'+data.penalty+' s',1.45)
    }
    if(type==='recover'){
      this.input.feedback.stop()
      g.crashes.reset(s)
      g.trails.reset()
      g.leaves.reset()
      g.cockpit.repair?.()
      g.force=true
      hud.toast(data?.penalty?'Car repaired   +'+data.penalty+' s':'Car repaired',1.55)
    }
    if(type==='shiftLimit')hud.toast('Too fast for that gear',1.18)
    if(type==='pilot')this.audio.cue(data?'confirm':'back')
    if(type==='split'){
      grantTurbo(s,25)
      hud.toast(this.sectors.notice(s,this.trial,this.prefs.rival),3)
    }
    if(type==='pass'){
      grantTurbo(s,18)
      this.skills?.pass(data)
    }
    if(type==='land'){
      const air=data?.airTime||0
      if(air>.32)this.skills?.add('Big Air',Math.min(1400,Math.round(air*440)),air>1.0)
      if(air>.65)hud.toast(`AIR TIME   ${air.toFixed(2)} s`,1.45)
    }
    if(type==='finish'){
      this.skills?.bank()
      this.lastReward=this.skills?.awardEvent(this.activeMap,s.competing?s.race.place:1,s.timing)
      if(s.pair){this.menu.show('duoFinish');return}
      if(s.racing&&s.valid&&(!this.prefs.best||s.timing<this.prefs.best)){
        this.record=true;this.prefs.best=s.timing;this.save()
      }
      this.journey.finish(s)
      this.sectors.finish(s,this.trial,this.prefs.rival)
      this.trial.finish(s,this.record,!staging)
      this.menu.show('finish')
    }
  }
  measure(now,dt){
    const f=this.stats
    const rawTarget=frameRates[this.prefs.frameLimit]||60
    const target=rawTarget>75?75:rawTarget
    if(!f.start){f.start=now;return}
    f.count++
    // Include every interval in displayed FPS. Use only normal frame
    // intervals to decide whether fewer shaded pixels would actually help.
    if(dt>0&&dt<.157){
      f.steady++;f.seconds+=dt
      if(dt*target>1.32)f.lag++
      if(dt*target<1.08)f.fast++
    }
    const elapsed=now-f.start
    if(elapsed<1160)return
    this.fps=1000*f.count/elapsed
    if(this.prefs.dynamic&&now>this.cooldown&&f.seconds>.59){
      const next=nextScale(this.autoScale,this.plan,f,target,this.workTimer.cost())
      if(next!==this.autoScale){
        this.cooldown=now+(next>this.autoScale?3390:600)
        this.autoScale=next
        this.quality()
      }
    }
    this.resetStats()
  }
  frame(now){
    requestAnimationFrame(this.frame)
    if(document.hidden||this.lost||this.saving)return
    const s=this.state,g=this.game
    if(g.canvas.clientWidth>2&&g.canvas.clientHeight>2&&(Math.abs(g.canvas.clientWidth-g.width)>1||Math.abs(g.canvas.clientHeight-g.height)>1)){
      this.plan=null;this.quality();g.resize();this.dirty=true
    }
    const seconds=this.last?(now-this.last)*.001:0
    this.last=now
    const input=this.input.read()
    if(s.pair)this.duo.tickGate()
    if(g.look.update(input,seconds,!!this.menu.page,this.reducedMotion.matches))this.invalidate()
    const parked=!s.pair&&!this.party?.inSession&&!s.time&&!s.started&&!s.autopilot&&s.rain<.01&&
      !input.brake&&!input.hand&&!input.throttle&&!input.turn
    const still=!!this.menu.page||parked||this.duo.locked
    if(this.still!==still){
      this.still=still
      this.dirty=true
      this.fps=0
      this.resetStats()
      this.quality()
    }
    const partyCmp=!this.menu.page?getPartyComparison(this):null
    if(!still){
      this.step+=clamp(seconds,0,.1)
      while(this.step>=TICK&&!s.finished){
        const budget=TICK/impactRate(s)
        if(this.step<budget)break
        this.step-=budget
        if(!this.party?.locked)s.tick(input)
        this.skills?.tick(s,TICK)
        this.party?.tick(s,TICK)
        this.input.feedback.sample(s,TICK)
        if(s.racing)this.trial.tick(s)
        if(s.wrecked&&s.wreckTime>wreckDuration)s.recover()
      }
      this.journey.checkpoint(s)
      this.input.feedback.flush(now)
      if(s.racing&&!s.finished)this.trial.show(s,this.prefs.rival)
      const active=!!s.pair||this.party?.inSession||s.wrecked||s.autopilot||Math.abs(s.vel)>.12||s.idle<1.6||(s.racing||s.competing)&&s.started
      if(!active&&!this.dirty&&now-this.lastDraw<65)return
      if(!this.pacer.present(now,frameRates[this.prefs.frameLimit],this.dirty||s.finished))return
      if(active)this.measure(now,(now-this.lastDraw)*.001)
      else{this.fps=0;this.resetStats()}
      this.audio.update(s)
      if(!this.hud.root.hidden){
        if(s.pair&&now>=this.hud.nextMap)this.hud.peer(this.duo.status())
        this.hud.updateSkill(this.skills?.snapshot())
        this.hud.updatePartyBadge(this.party?.statusText())
        if(partyCmp)this.hud.updatePartyCompare(partyCmp,this.prefs.imperial)
        else this.hud.hidePartyCompare?.()
        this.hud.updateNameTags(s.nearby,g.camera,g.canvas.clientWidth,g.canvas.clientHeight)
        this.hud.update(s,now,this.fps)
      }
    }else{
      if(!this.menu.page&&this.dirty){
        this.audio.update(s)
        if(!this.hud.root.hidden){
          this.hud.updatePartyBadge(this.party?.statusText())
          if(partyCmp)this.hud.updatePartyCompare(partyCmp,this.prefs.imperial)
          else this.hud.hidePartyCompare?.()
          this.hud.update(s,now,0)
        }
      }
      this.hud.expire(now)
      if(!this.dirty){
        // Only run costly multi-sample refinement in Photo mode so menus & Garage stay instant
        if(this.menu.page==='photo'&&this.samples<stillSamples(this.menu.orbit))g.refine(s,this.samples++)
        return
      }
    }
    this.lastDraw=now
    this.dirty=false
    this.samples=1
    const measure=!still&&this.prefs.dynamic&&this.workTimer.begin()
    try{g.draw(s,s.time,this.menu.page?this.menu.orbit:null,still)}
    finally{if(measure)this.workTimer.end()}
  }
}

async function start(){
  const release=showPlates(loader)
  try{const app=new Strada();await app.prepare()}finally{release()}
}
export function launch(){return start().catch(fatal)}