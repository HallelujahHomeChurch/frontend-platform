import {useEffect,useRef,useState,type RefObject} from 'react';
import {attachAudioSource} from './audio-source.js';

export type ForegroundFailure='foreground-return'|'foreground-rebuild';
export type BackgroundControls={play:()=>void;pause:()=>void;seek:(time:number)=>void;hold:(time:number)=>void;reloadLiveVideo:()=>void;stop:()=>void;snapshot:()=>{time:number;paused:boolean;rate:number};settings:(value:{muted?:boolean;volume?:number;rate?:number})=>void};
type Options={audioRef:RefObject<HTMLAudioElement|null>;videoRef:RefObject<HTMLVideoElement|null>;mediaRef:RefObject<HTMLMediaElement|null>;externalRef?:RefObject<HTMLMediaElement|null>;pauseRef?:RefObject<(()=>void)|null>;url:string|undefined;videoUrl:string;mode?:'vod'|'live';onPosition?:(time:number)=>void;pausedIntent:RefObject<boolean>;onError:()=>void;recoverForeground?:boolean;onReturnFailure?:(reason:ForegroundFailure)=>void;returnTarget?:(time:number,ranges:TimeRanges)=>number|null;onChange:()=>void;onBlocked:()=>void};
export function useBackgroundAudio(options:Options){
 const callbacks=useRef(options);callbacks.current=options;
 const controls=useRef<BackgroundControls|null>(null);
 const [state,setState]=useState({owner:0,paused:true,muted:false,volume:1});
 const {audioRef,videoRef,mediaRef,externalRef,pauseRef,url,videoUrl,mode,pausedIntent}=options;
 useEffect(()=>{
  const audio=audioRef.current,video=videoRef.current;if(!audio||!video||!url)return;
  let phase:'foreground'|'background'|'returning'='foreground',disposed=false,stopped=false,armed=false,interrupted=false,generation=0;
  let pending:{token:number;target:number;unlock:boolean}|null=null;
  let returnGeneration=0,lastTarget:number|undefined;
  let returnTimer:ReturnType<typeof setTimeout>|undefined,frameCallback:number|undefined;
  let fallbackFrameTime:number|undefined,verifyingRebuild=Boolean(options.recoverForeground&&!pausedIntent.current);
  const isLive=mode==='live';
  // Native HLS can require user activation on the companion element before locking.
  const nativeHls=audio.canPlayType('application/vnd.apple.mpegurl');
  // Chromium may advertise native HLS even though the player selects standard MSE.
  const standardMse=!('ManagedMediaSource' in window)&&navigator.vendor==='Google Inc.'&&
   window.MediaSource?.isTypeSupported?.('video/mp4; codecs="avc1.42E01E,mp4a.40.2"');
  const lazyLive=isLive&&(!nativeHls||standardMse);
  let backgroundPlayPending=false;
  let detach:(()=>void)|undefined;
  // Preserve the DVR clock while the newly attached background source gets metadata.
  let audioStart:number|null=null;
  let sourceGeneration=0;
  const expectedPause=new WeakMap<HTMLMediaElement,number>();
  const releaseSource=()=>{
   ++sourceGeneration;
   const release=detach;detach=undefined;
   release?.();
   expectedPause.delete(audio);
  };
  const clearReturn=()=>{
   ++returnGeneration;lastTarget=undefined;clearTimeout(returnTimer);returnTimer=undefined;fallbackFrameTime=undefined;
   if(frameCallback!==undefined){video.cancelVideoFrameCallback(frameCallback);frameCallback=undefined;}
  };
  const boundReturn=(reason:ForegroundFailure='foreground-return')=>{
   clearReturn();
   returnTimer=setTimeout(()=>{
    if(disposed||stopped||pausedIntent.current||document.visibilityState==='hidden')return;
    clearReturn();
    if(callbacks.current.onReturnFailure)callbacks.current.onReturnFailure(reason);else callbacks.current.onError();
   },10000);
  };
  const checkProgress=()=>{
   if(pausedIntent.current||!armed||interrupted){clearReturn();return;}
   if(typeof video.requestVideoFrameCallback!=='function'||typeof video.cancelVideoFrameCallback!=='function'){
    fallbackFrameTime=video.currentTime;return;
   }
   let first:number|undefined;
   const serial=returnGeneration;
   const frame:VideoFrameRequestCallback=(_now,metadata)=>{
    if(serial!==returnGeneration||disposed||stopped)return;
    frameCallback=undefined;
    if(first!==undefined&&metadata.mediaTime>first){clearReturn();return;}
    first=metadata.mediaTime;frameCallback=video.requestVideoFrameCallback(frame);
   };
   frameCallback=video.requestVideoFrameCallback(frame);
  };
  let userMuted=video.muted,volume=video.volume,rate=video.playbackRate;

  const owner=()=>phase==='background'?audio:video;
  const pause=(element:HTMLMediaElement)=>{if(!element.paused){expectedPause.set(element,(expectedPause.get(element)??0)+1);element.pause();}};
  const publish=()=>{
   mediaRef.current=owner();if(externalRef)externalRef.current=owner();
   setState(previous=>{const next={owner:phase==='background'?1:0,paused:pausedIntent.current||!armed||interrupted,muted:userMuted,volume};return previous.owner===next.owner&&previous.paused===next.paused&&previous.muted===next.muted&&previous.volume===next.volume?previous:next;});
   callbacks.current.onChange();
  };
  const wanted=(element:HTMLMediaElement)=>!disposed&&!stopped&&armed&&!pausedIntent.current&&!interrupted&&phase!=='returning'&&(element===owner()||element===audio&&!lazyLive&&phase==='foreground');
  const reconcile=()=>{
   const videoMuted=disposed||stopped||phase!=='foreground'||userMuted,audioMuted=disposed||stopped||phase!=='background'||audioStart!==null||userMuted;
   if(video.muted!==videoMuted)video.muted=videoMuted;if(audio.muted!==audioMuted)audio.muted=audioMuted;
   for(const element of [video,audio]){if(element.volume!==volume)element.volume=volume;if(element.playbackRate!==rate)element.playbackRate=rate;if(!wanted(element))pause(element);}
  };
  const play=(element:HTMLMediaElement)=>{
   const token=generation;
   const sourceToken=sourceGeneration;
   const startingBackground=lazyLive&&element===audio&&phase==='background';
   if(startingBackground)backgroundPlayPending=true;
   void element.play().then(()=>{if(startingBackground&&sourceToken===sourceGeneration)backgroundPlayPending=false;reconcile();}).catch(()=>{if(!disposed&&!stopped&&token===generation&&wanted(element)&&element===owner()){clearReturn();pausedIntent.current=true;reconcile();publish();callbacks.current.onBlocked();}});
  };
  const loadBackground=()=>{
   if(!lazyLive||detach||phase!=='background'||!armed||pausedIntent.current)return;
   const token=++sourceGeneration;
   const release=attachAudioSource(audio,url,()=>{if(token===sourceGeneration)fail();},videoUrl,audioStart??undefined);
   if(token===sourceGeneration)detach=release;else release();
  };
  const run=()=>{loadBackground();reconcile();if(wanted(audio)&&(!lazyLive||audioStart===null))play(audio);if(wanted(video))play(video);};
  const position=(element:HTMLMediaElement,time:number)=>{if(element.readyState&&Number.isFinite(time)){if(element===owner())callbacks.current.onPosition?.(time);element.currentTime=Math.max(0,Number.isFinite(element.duration)?Math.min(element.duration,time):time);}};
  const ready=()=>{
   const target=pending;
   if(disposed||stopped||phase!=='returning'||!target||target.token!==generation||document.visibilityState==='hidden'||video.seeking||video.readyState<2)return;
   const resolveTarget=target.unlock?callbacks.current.returnTarget:undefined;
   const time=resolveTarget?resolveTarget(target.target,video.seekable):target.target;
   if(time===null)return;
   const tolerance=target.unlock?1:.1;
   if(Math.abs(video.currentTime-time)>tolerance||resolveTarget&&resolveTarget(video.currentTime,video.seekable)!==video.currentTime){
    if(target.unlock&&video.currentTime!==time&&lastTarget!==time){lastTarget=time;position(video,time);}
    return;
   }
   pending=null;phase='foreground';if(!lazyLive)position(audio,video.currentTime);run();publish();
   if(target.unlock)checkProgress();
  };
  const api:BackgroundControls={
   play:()=>{
    if(disposed||stopped)return;
    ++generation;
    pausedIntent.current=false;interrupted=false;armed=true;
    if(pending){pending.token=generation;if(pending.unlock)boundReturn();}
    if(phase==='foreground'){
     if(!lazyLive)position(audio,video.currentTime);
    }
    run();publish();ready();
    if(verifyingRebuild){verifyingRebuild=false;checkProgress();}
   },
   pause:()=>{clearReturn();++generation;if(pending)pending.token=generation;pausedIntent.current=true;interrupted=false;reconcile();publish();},
   seek:time=>{++generation;if(pending)pending={...pending,token:generation,target:time};if(audioStart!==null)audioStart=time;position(owner(),time);if(phase==='foreground'&&!lazyLive)position(audio,time);publish();ready();},
   reloadLiveVideo:()=>{
    if(!isLive||phase!=='foreground'||!wanted(video))return;
    // Keep the media elements activated by the viewer and clamp DVR time to the new playlist.
    ++generation;phase='returning';pending={token:generation,target:video.currentTime,unlock:true};
    reconcile();boundReturn();video.load();
   },
   hold:time=>{if(phase==='background')return;clearReturn();++generation;phase='returning';pending={token:generation,target:time,unlock:false};reconcile();publish();},
   settings:value=>{if(value.muted!==undefined)userMuted=value.muted;if(value.volume!==undefined)volume=value.volume;if(value.rate!==undefined)rate=value.rate;reconcile();publish();},
   snapshot:()=>({time:pending?.target??audioStart??owner().currentTime,paused:pausedIntent.current||interrupted,rate}),
   stop:()=>{clearReturn();stopped=true;++generation;pending=null;reconcile();if(lazyLive)releaseSource();},
  };
  controls.current=api;if(pauseRef)pauseRef.current=api.pause;
  const visibility=()=>{
   if(stopped||disposed)return;
   ++generation;
   if(document.visibilityState==='hidden'){
    if(phase==='background')return;
    clearReturn();
    const target=pending?.target??video.currentTime;
    userMuted=phase==='foreground'?video.muted:userMuted;volume=video.volume;rate=video.playbackRate;

    phase='background';pending=null;interrupted=false;
    if(lazyLive)audioStart=target;
    reconcile();loadBackground();
    if(!lazyLive)position(audio,target);
    else if(detach&&audio.readyState){position(audio,target);audioStart=null;}
    reconcile();publish();if(armed&&wanted(audio)&&(!lazyLive||audioStart===null))play(audio);
   }else if(phase==='background'){
    // An OS interruption is not a new play command.
    if(armed&&audio.paused&&audioStart===null&&!backgroundPlayPending)pausedIntent.current=true;
    backgroundPlayPending=false;
    if(audioStart===null)userMuted=audio.muted;
    volume=audio.volume;rate=audio.playbackRate;
    phase='returning';pending={token:generation,target:audioStart??audio.currentTime,unlock:true};audioStart=null;if(armed&&!pausedIntent.current)boundReturn();reconcile();
    if(lazyLive)releaseSource();
    const target=callbacks.current.returnTarget?callbacks.current.returnTarget(pending.target,video.seekable):pending.target;
    if(target!==null&&video.readyState){lastTarget=target;position(video,target);}
    publish();ready();
   }
  };
  const listeners:Array<[HTMLMediaElement,string,()=>void]>=[];
  const listen=(element:HTMLMediaElement,event:string,handler:()=>void)=>{element.addEventListener(event,handler);listeners.push([element,event,handler]);};
  // Only callers with an explicit stop command can distinguish authority stops from iPhone's pre-hide pause.
  for(const element of [video,audio]){
   listen(element,'pause',()=>{const expected=expectedPause.get(element)??0;if(expected){expectedPause.set(element,expected-1);return;}if(disposed||stopped||element!==owner()||phase==='returning'||!element.paused||element===audio&&lazyLive&&audioStart!==null)return;if(phase==='foreground'&&pauseRef){clearReturn();++generation;interrupted=true;reconcile();publish();}else api.pause();});
   listen(element,'ended',()=>{if(element===owner())api.pause();});
   listen(element,'volumechange',()=>{if(element!==owner()||phase==='returning'||disposed||element===audio&&audioStart!==null)return;userMuted=element.muted;volume=element.volume;reconcile();publish();});
   listen(element,'ratechange',()=>{if(element!==owner()||disposed)return;rate=element.playbackRate;reconcile();publish();});
   listen(element,'timeupdate',()=>{if(element===video&&fallbackFrameTime!==undefined&&!video.seeking&&!video.paused&&video.readyState>=2&&video.currentTime>fallbackFrameTime)clearReturn();if(element===owner())publish();});
  }
  listen(video,'seeked',()=>{if(phase==='foreground'&&!lazyLive)position(audio,video.currentTime);ready();});
  for(const event of ['loadedmetadata','canplay','loadeddata'])listen(video,event,()=>{if(pending&&!pending.unlock&&video.readyState&&Math.abs(video.currentTime-pending.target)>.1)position(video,pending.target);ready();});
  listen(audio,'loadedmetadata',()=>{
   if(lazyLive&&phase==='background'&&audioStart!==null){position(audio,audioStart);audioStart=null;reconcile();if(wanted(audio))play(audio);}
   else if(!lazyLive&&phase==='foreground')position(audio,video.currentTime);
  });
  const fail=()=>{if(!disposed&&!stopped&&(!lazyLive||phase==='background')){callbacks.current.onError();api.stop();}};
  listen(audio,'error',fail);
  document.addEventListener('visibilitychange',visibility);
  reconcile();publish();if(verifyingRebuild)boundReturn('foreground-rebuild');if(document.visibilityState==='hidden')visibility();
  if(url!==new URL(isLive?'480p/index.m3u8':'audio/aac-hls-v1/index.m3u8',videoUrl).href){callbacks.current.onError();api.stop();}
  else if(!lazyLive)detach=attachAudioSource(audio,url,fail,isLive?videoUrl:undefined);
  return()=>{clearReturn();disposed=true;++generation;for(const [element,event,handler]of listeners)element.removeEventListener(event,handler);document.removeEventListener('visibilitychange',visibility);if(controls.current===api)controls.current=null;if(pauseRef?.current===api.pause)pauseRef.current=null;reconcile();releaseSource();};
 },[audioRef,videoRef,mediaRef,externalRef,pauseRef,url,videoUrl,mode,pausedIntent]);
 return {controls,...state};
}
