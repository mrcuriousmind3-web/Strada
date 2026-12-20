import {icon} from './icons.js'
import {tyreMessage} from './casing.js'
import {touchLayout,setTouch} from './touch.js'
import {Chart} from './chart.js'
import {timeToRepair} from './incident.js'
import {clamp,sections,stageAt,STAGE,LENGTH,finishName,timeStr} from './route.js'
import {outlinedSpeed,dial,startAngle,sweep} from './instruments.js'
import {compass} from './navigation.js'
import {modelIdOf} from './catalog.js'
export {dial}
const $=id=>document.getElementById(id)
const text=(el,v)=>{if(el.textContent!==v)el.textContent=v}
const attribute=(el,key,v)=>{if(el.getAttribute(key)!==v)el.setAttribute(key,v)}

export function lengthLabel(m,imperial=false){
  const n=Math.max(0,m)
  const long=n*(imperial?1/1609.344:.001)
  if(long<.1)return imperial?Math.ceil(n*3.28084)+' ft':Math.ceil(n)+' m'
  return long.toFixed(1)+(imperial?' mi':' km')
}
const waypoint=`<svg viewBox="0 0 24 24" fill="none" class="waypoint" aria-hidden="true">
  <path d="M12 1.65 22.35 12 12 22.35 1.65 12Z" stroke="currentColor" stroke-width="2.35"/>
  <path d="M12 8.95 15.05 12 12 15.05 8.95 12Z" fill="currentColor"/>
</svg>`

// Picture the car looking forward. Keep an individual marker even if two
// tyres fail at once and the text has switched to a count.
function axleDiagram(mask,ruptured){
  let wheels=''
  for(let i=0;i<4;i++){
    const ink=ruptured&(1<<i)?'#ff6246':mask&(1<<i)?'#ffc552':'#b0bdc0'
    wheels+='<rect x="'+(i%2?17.1:.9)+'" y="'+(i<2?3.5:18.5)+'" width="4" height="8" rx="1.25" fill="'+ink+'"/>'
  }
  return '<svg class="axle" viewBox="0 0 22 30" aria-hidden="true"><path fill="none" stroke="#dce8e7" stroke-width="1.2" stroke-linejoin="round" d="M7 25.5V6Q7 2 11 2T15 6V25.5Q15 28 11 28T7 25.5ZM7.3 10H15M7.3 21H15"/>'+wheels+'</svg>'
}

export class HUD{
  constructor(onAction){
    const hud=this.root=$('hud')
    hud.innerHTML=`
      <div class="objective">
        <aside id="standing" hidden><span>Position</span><div><strong id="rank">6</strong><small id="field">/ 6</small></div></aside>
        <div class="routeUnit">
          <div class="objectiveTitle"><span id="place"></span><span class="trackRule"><i id="progress"></i></span></div>
          <div class="nextLeg">`+waypoint+`<span id="next"></span><span id="remain">4.0 km</span></div>
          <div id="partner" hidden></div>
          <div class="now" id="now" role="status"></div>
        </div>
      </div>
      <div class="corner">
        <aside id="timer" hidden>
          <span id="discipline">Time trial</span><strong id="chrono">00:00.000</strong>
          <small id="rival"></small><small id="penalty"></small>
        </aside>
        <div class="quick">
          <button class="tapCamera" data-hold="back" aria-label="Hold for rear view">`+icon('rear',18)+`</button>
          <button class="tapCamera" data-do="camera" aria-label="Change camera">`+icon('view',18)+`</button>
          <button data-do="sound" id="sound" aria-label="Toggle audio" title="Toggle audio · M"></button>
          <i></i>
          <button data-do="pause" aria-label="Pause" title="Pause · Escape">`+icon('pause',18)+`</button>
        </div>
        <div id="fps" hidden></div>
      </div>
      <div class="boostVignette" id="boostFx" aria-hidden="true"></div>
      <div class="speedLines" id="speedLines" aria-hidden="true"></div>
      <div id="splitHud" hidden>
        <i class="splitDivider" aria-hidden="true"></i>
        <div class="compareBar">
          <div class="cmpSide p1">
            <span class="cmpTag">P1</span>
            <div class="cmpInfo"><b id="spP1Name">Player 1</b><div class="cmpNitro"><i id="spP1Nitro"></i></div></div>
            <strong id="spP1Spd">0</strong>
            <span class="cmpDelta" id="spP1Gap">EVEN</span>
          </div>
          <div class="cmpMid">
            <span class="cmpTime" id="spTime">00:00.0</span>
            <div class="cmpTrack"><i class="dot1" id="spDot1"></i><i class="dot2" id="spDot2"></i></div>
            <span class="cmpGapText" id="spGap">SIDE BY SIDE</span>
          </div>
          <div class="cmpSide p2">
            <span class="cmpDelta" id="spP2Gap">EVEN</span>
            <strong id="spP2Spd">0</strong>
            <div class="cmpInfo"><b id="spP2Name">Player 2</b><div class="cmpNitro"><i id="spP2Nitro"></i></div></div>
            <span class="cmpTag">P2</span>
          </div>
        </div>
        <div class="splitDial p1">
          <span class="sdGear" id="spD1Gear">1</span>
          <strong id="spD1Spd">0</strong>
          <small id="spD1Unit">MPH</small>
          <div class="sdBar"><i id="spD1Bar"></i></div>
        </div>
        <div class="splitDial p2">
          <span class="sdGear" id="spD2Gear">1</span>
          <strong id="spD2Spd">0</strong>
          <small id="spD2Unit">MPH</small>
          <div class="sdBar"><i id="spD2Bar"></i></div>
        </div>
      </div>
      <div id="nameTags" aria-hidden="true"></div>
      <div id="skillPop" hidden aria-live="polite"></div>
      <div class="navigator"><canvas id="map" width="448" height="448" aria-label="Route ahead"></canvas></div>
      <div class="instruments">
        `+dial()+`
        <span id="gear">1</span>
        <span id="speed">0</span>
        <svg id="speedFace" viewBox="-78 -36 156 72" fill="none" stroke="currentColor" stroke-width="5.66" stroke-linecap="butt" stroke-linejoin="round" aria-hidden="true"></svg>
        <span id="units">km/h</span>
        <div class="nitroBar" aria-label="Turbo boost"><span class="nitroLabel">NOS</span><div class="nitroTrack"><i id="nitroFill"></i></div><span id="nitroPct">100%</span><kbd class="nosKey">SHIFT</kbd></div>
        <div class="assists"><span id="abs">ABS</span><span id="driveMode">Tour</span><span id="tcs">TCS</span></div>
      </div>
      <div class="quickPartyBar" id="quickPartyBar" hidden>
        <button data-do="splitToggle" id="splitToggleBtn" hidden aria-label="Toggle side-by-side split view">SPLIT / FULL</button>
        <button data-do="party" id="partyOpenBtn" aria-label="Open party menu">`+icon('duo',16)+` <span id="partyBadge">Party</span></button>
      </div>
      <strong id="duoCount" hidden aria-live="polite"></strong>
      <button class="signal" id="signal" aria-live="polite" data-do="recover" hidden disabled></button>
      `+touchLayout()
    this.chart=new Chart()
    this.drawMap=compass($('map'),this.chart)
    this.redline=7850
    this.showTime=0;this.nextMap=0
    this.announce=''
    this.isTouch=matchMedia('(pointer:coarse)')
    this.wideCabin=matchMedia('(min-aspect-ratio:4/3)')
    this.mapFrame=hud.querySelector('.navigator')
    hud.querySelectorAll('button[data-do]').forEach(b=>b.onclick=()=>{onAction(b.dataset.do);b.blur()})
  }
  updatePrefs(p){
    $('sound').innerHTML=icon(p.muted?'muted':'volume',20)
    $('sound').setAttribute('aria-pressed',String(!p.muted))
    $('units').textContent=p.imperial?'mph':'km/h'
    $('fps').hidden=!p.fps
    $('paddles').hidden=!p.gearbox
    setTouch(this.root,p)
    this.imperial=p.imperial
    this.compact=p.layout===1
    this.root.classList.toggle('compact',this.compact)
    this.root.classList.toggle('highContrast',!!p.highContrast)
    this.root.dataset.cb=p.colorblind||0
    this.root.dataset.scale=p.textScale||0
    this.reduceMotion=!!p.reduceMotion
    this.root.querySelector('.instruments').hidden=p.camera===4
    this.dialVisible=p.camera!==4
    this.nextMap=0
  }
  peer(value){
    const partner=$('partner')
    text(partner,value)
    partner.hidden=!value
    if(!value)$('duoCount').hidden=true
  }
  toast(value,seconds=2){
    text($('now'),value)
    $('now').classList.add('in')
    this.showTime=performance.now()+seconds*1000
  }
  updateSkill(snap){
    const el=$('skillPop')
    if(!el)return
    if(!snap){el.hidden=true;return}
    el.hidden=false
    if(snap.flash){
      el.className=snap.flash.broken?'broken':'banked'
      el.innerHTML=snap.flash.broken?'<b>CHAIN BROKEN</b>':'<b>+'+snap.flash.total.toLocaleString()+'</b><small>SKILL BANKED · ×'+snap.flash.mult+'</small>'
      return
    }
    el.className='active'
    el.innerHTML='<div class="skHead"><b>'+snap.score.toLocaleString()+'</b><span>×'+snap.mult+'</span></div><small>'+snap.tags.join(' · ')+'</small><i style="transform:scaleX('+snap.ratio.toFixed(2)+')"></i>'
  }
  updatePartyBadge(textVal,hasSplit=false){
    const bar=$('quickPartyBar'),b=$('partyBadge'),pb=$('partyOpenBtn'),st=$('splitToggleBtn')
    if(!bar)return
    bar.hidden=!textVal&&!hasSplit
    if(pb)pb.hidden=!textVal
    if(b&&textVal)text(b,textVal)
    if(st)st.hidden=!hasSplit
  }
  updateSplit(info,imperial=true){
    const el=$('splitHud')
    if(!el||!info?.active)return
    el.hidden=false
    this.root.classList.add('splitActive')
    const mult=imperial?.621371:1,unit=imperial?'MPH':'KM/H'
    const s1=Math.round(info.p1.speed*mult),s2=Math.round(info.p2.speed*mult)
    text($('spP1Name'),info.p1.carName||info.p1.name||'P1')
    text($('spP2Name'),info.p2.carName||info.p2.name||'P2')
    text($('spP1Spd'),String(s1))
    text($('spP2Spd'),String(s2))
    $('spP1Nitro').style.transform='scaleX('+info.p1.nitro.toFixed(3)+')'
    $('spP2Nitro').style.transform='scaleX('+info.p2.nitro.toFixed(3)+')'
    const gapAbs=Math.abs(info.gapM),gapStr=imperial?Math.round(gapAbs*3.28084)+' ft':Math.round(gapAbs)+' m'
    text($('spGap'),info.leader===0?'SIDE BY SIDE':`P${info.leader} +${gapStr}`)
    text($('spP1Gap'),info.leader===1?'LEAD':info.leader===2?'−'+gapStr:'EVEN')
    text($('spP2Gap'),info.leader===2?'LEAD':info.leader===1?'−'+gapStr:'EVEN')
    $('spP1Gap').classList.toggle('lead',info.leader===1)
    $('spP2Gap').classList.toggle('lead',info.leader===2)
    text($('spTime'),timeStr(info.time||0).slice(0,7))
    $('spDot1').style.left=(info.p1.prog*100).toFixed(2)+'%'
    $('spDot2').style.left=(info.p2.prog*100).toFixed(2)+'%'
    text($('spD1Spd'),String(s1));text($('spD2Spd'),String(s2))
    text($('spD1Unit'),unit);text($('spD2Unit'),unit)
    text($('spD1Gear'),info.p1.gear<0?'R':String(info.p1.gear||1))
    text($('spD2Gear'),info.p2.gear<0?'R':String(info.p2.gear||1))
    $('spD1Bar').style.transform='scaleX('+info.p1.nitro.toFixed(3)+')'
    $('spD2Bar').style.transform='scaleX('+info.p2.nitro.toFixed(3)+')'
    $('spD1Bar').classList.toggle('active',!!info.p1.boosting)
    $('spD2Bar').classList.toggle('active',!!info.p2.boosting)
  }
  hideSplit(){
    const el=$('splitHud')
    if(el&&!el.hidden)el.hidden=true
    this.root.classList.remove('splitActive')
  }
  updateNameTags(cars,camera,width,height){
    const box=$('nameTags')
    if(!box)return
    if(!cars?.length){if(box.childElementCount)box.replaceChildren();return}
    let html=''
    for(const t of cars){
      if(!t.active||!t.partyPeer)continue
      const pos=t._screen
      if(!pos||pos.z>1||pos.z<-1)continue
      const x=(pos.x*.5+.5)*width,y=(-pos.y*.5+.5)*height
      if(x<0||x>width||y<0||y>height)continue
      const safeName=String(t.name||'Driver').replace(/[&<>"']/g,'')
      html+='<div class="nameTag" style="transform:translate('+Math.round(x)+'px,'+Math.round(y)+'px);--tag:'+(t.color||'#00d9ff')+'"><span>'+safeName+'</span></div>'
    }
    box.innerHTML=html
  }
  expire(now){
    if(this.showTime&&now>this.showTime){$('now').classList.remove('in');this.showTime=0}
  }
  update(s,now,fps){
    const section=stageAt(s.d)
    const dest=Math.min(LENGTH,(section+1)*STAGE)
    const v=s.kmh*(this.imperial?.621371:1)
    const racing=s.competing&&s.race
    if(this.current!==section||this.mode!==s.mode){
      this.current=section;this.mode=s.mode
      text($('place'),sections[section].name)
      text($('next'),sections[section+1]?.name||finishName)
      $('timer').hidden=!(s.racing||racing)
      $('standing').hidden=!racing
      text($('discipline'),racing?'Road race':'Time trial')
      this.root.classList.toggle('inEvent',!!(racing||s.racing))
      this.nextMap=0
    }
    this.root.classList.toggle('rolling',s.started)
    this.expire(now)
    if(now>=this.nextMap){
      // The Corsa and Falco show the route on their passenger-side
      // display. Keep the HUD map on the classic car and on narrow views
      // where the in-dash display is outside the camera's field of view.
      const onDash=!this.dialVisible&&modelIdOf(s.carId)!==2&&this.wideCabin.matches
      if(this.mapFrame.hidden!==onDash)this.mapFrame.hidden=onDash
      if(!this.compact&&!onDash)this.drawMap(s,dest)
      this.nextMap=now+48
      text($('remain'),lengthLabel(dest-s.d,this.imperial))
      $('progress').style.transform='scaleX('+clamp((s.d-section*STAGE)/STAGE,.01,1)+')'
      if(!$('fps').hidden)text($('fps'),fps>0?Math.round(fps)+' FPS':'— FPS')
    }
    if(racing){
      text($('chrono'),timeStr(s.timing))
      const first=racing.place===1,gap=first?racing.behind:racing.ahead
      text($('rank'),String(racing.place))
      text($('field'),'/ '+racing.total)
      $('rival').classList.toggle('ahead',first)
      text($('rival'),s.started&&gap!=null?(first?'Lead  ':'Next  ')+lengthLabel(gap,this.imperial):'')
      text($('penalty'),'')
    }else if(s.racing){
      text($('chrono'),timeStr(s.timing))
      const target=s.rival,delta=target?.delta??0
      const lead=delta<-.0049
      $('rival').classList.toggle('ahead',lead)
      text($('rival'),target?target.label+'   '+(s.started?(lead?'−':'+')+Math.abs(delta).toFixed(2):timeStr(target.target)):'')
      text($('penalty'),s.penalty?'+'+s.penalty+' s':'')
    }
    if(this.redline!==s.maxRPM){
      this.redline=s.maxRPM
      this.root.querySelector('.rpm').outerHTML=dial(s.maxRPM)
    }
    if(this.dialVisible){
      const rpm=clamp(s.rpm/(1000*Math.ceil(s.maxRPM/1000)),0,1)
      if(!this.compact){
        attribute($('needle'),'transform','rotate('+(startAngle+sweep*rpm).toFixed(3)+' 132 132)')
        attribute($('rpmPath'),'stroke-dasharray',(rpm*100).toFixed(4)+' 100')
        attribute($('rpmPath'),'stroke',s.rpm>.89*s.maxRPM?'#ff634a':'#fff')
      }
      const n=Math.round(v)
      if(n!==this.lastSpeed){
        this.lastSpeed=n
        text($('speed'),String(n))
        $('speedFace').innerHTML=outlinedSpeed(n)
      }
      const manual=s.manual&&!s.autopilot&&s.gear>0
      text($('gear'),s.gear<0?'R':manual?'M'+s.gear:String(s.gear))
      $('gear').classList.toggle('sequential',manual)
      $('gear').classList.toggle('shiftReady',manual&&s.rpm>s.maxRPM*.92)
      text($('driveMode'),s.autopilot?'Cruise':s.assist)
      $('tcs').classList.toggle('active',s.tcs>.14)
      $('abs').classList.toggle('active',s.abs>.14)
      const cap=s.turboCap||100
      const pct=clamp((s.turbo??cap)/cap,0,1)
      const fill=$('nitroFill'),np=$('nitroPct'),fx=$('boostFx'),sl=$('speedLines')
      if(fill)fill.style.transform='scaleX('+pct.toFixed(3)+')'
      if(np)text(np,Math.round(pct*100)+'%')
      if(fill)fill.classList.toggle('active',!!s.boosting)
      if(fx)fx.style.opacity=this.reduceMotion?'0':((s.boostLevel||0)*.72).toFixed(3)
      if(sl)sl.style.opacity=this.reduceMotion?'0':((s.boostLevel||0)*.82).toFixed(3)
      this.root.classList.toggle('boosting',!!s.boosting)
    }
    const fade=Math.max(s.ride?.frontFade??0,s.ride?.rearFade??0)
    this.hot=fade>(this.hot?.054:.124)
    const tyre=tyreMessage(s)
    const mechanical=!!(tyre||s.engineDamage>.27||s.tyreDamage?.some(w=>w>.38))
    const touch=this.isTouch.matches
    const repair=!!(s.wrecked||tyre||mechanical&&!this.hot)
    const note=s.wrecked?'Recovering in '+Math.max(1,Math.ceil(timeToRepair(s)))+' s':
      tyre||(this.hot?'Brake temperature high':mechanical?(s.engineDamage>.27?'Engine damage':'Wheel damage'):'')
    let mask=s.ride?.burstMask||0
    if(note)for(let i=0;i<4;i++)if(s.tyreDamage?.[i]>.38||s.ride?.wheels[i]?.pressure<.81)mask|=1<<i
    const burst=s.ride?.burstMask||0
    const key=note?note+','+mask+','+burst+','+touch:''
    if(key!==this.announce){
      this.announce=key
      const el=$('signal')
      el.hidden=!note
      el.disabled=!repair
      if(!note){el.textContent='';el.removeAttribute('aria-label');return}
      // Only fixed HUD copy and locally computed numerical values are drawn.
      const mark=mask?axleDiagram(mask,burst):icon(this.hot&&!repair?'brake':'car',22)
      const hint=touch?'Tap to repair':'Press R to repair'
      el.setAttribute('aria-label',note+(repair?'. '+hint:''))
      el.classList.toggle('severe',!!burst||s.wrecked)
      el.innerHTML=mark+'<span><b>'+note+'</b>'+(repair?'<small>'+hint+'</small>':'')+'</span>'
    }
  }
}