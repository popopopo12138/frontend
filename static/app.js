
// 每个标签页独立登录：令牌存在 sessionStorage（不跨标签共享）
(function tabSession() {
  if (typeof window === 'undefined' || !window.fetch) return;
  const KEY = 'shotlab_tab_token';
  const nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const options = init ? Object.assign({}, init) : {};
    let token = null;
    try { token = sessionStorage.getItem(KEY); } catch (e) {}
    if (token) {
      const headers = new Headers(options.headers || {});
      headers.set('Authorization', 'Bearer ' + token);
      options.headers = headers;
    }
    return nativeFetch(input, options).then(async response => {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (url.indexOf('/api/account/login') >= 0 || url.indexOf('/api/account/register') >= 0) {
        try {
          const clone = response.clone();
          const data = await clone.json();
          if (data && data.token) sessionStorage.setItem(KEY, data.token);
        } catch (e) {}
      }
      return response;
    });
  };
})();
'use strict';
const $ = id => document.getElementById(id);
const state = { file: null, objectUrl: null, report: null, chart: null, angle: 'elbow',
  task: null, generation: 0, timer: null, started: 0, pendingSeek: null,
  privacy: null, durationValid: true, recent: null, taskInfo: null, deletingTask: null,
  selectionGeneration: 0, checkController: null, checkStatus: 'idle', metadataReady: false, shootingMode: null, preflightResult: null, modeHint: 'unknown', user: null, historyRecords: [], classes: [], classGeneration: 0, reportGeneration: 0, selectedClass: null, shareTask: null, role: 'student', subjectPoint: null, subjectDraft: null, clip: null, clipDirty: false, clipPreview: null, selectedSport: 'basketball', selectedAction: 'shooting' };
const RECENT_KEY = 'shotlab.recent.v1';
const OWNED_KEY = 'shotlab.owned.v1';
const ownedTasks = new Map();
const stages = ['queued', 'loading_model', 'detecting_pose', 'locating_release', 'scoring', 'rendering_video', 'done'];
const angleNames = {elbow:'肘关节', knee:'膝关节', forearm:'大臂仰角', torso:'躯干倾斜'};
const dimensionAngles = {elbow_extension:'elbow', knee_extension:'knee', forearm_angle:'forearm', torso_stability:'torso', smoothness:'elbow', follow_through:'forearm'};
const numeric = value => typeof value === 'number' && Number.isFinite(value);
const number = (value, digits=1) => numeric(value) ? value.toFixed(digits) : '—';
const seconds = value => `${number(value, 2)} 秒`;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const text = (id, value) => { $(id).textContent = value; };
const isLowQuality = report => report.assessment_status === 'retake_recommended' || report.detection_quality?.low_quality;
const windowText = range => range ? `${seconds(range.start_time)}–${seconds(range.end_time)} · ${range.sample_count} 个有效帧` : '未提供取样片段';

function showPage(id) {
  document.querySelectorAll('.screen').forEach(page => { page.hidden = page.id !== id; });
  document.body.classList.toggle('cover-active',id==='cover-page');
  $('student-upload-back').hidden = id !== 'upload-page' || !state.user || state.role !== 'student';
  $('recent-analysis').hidden = id !== 'upload-page' || !!state.user || !state.recent;
  $('account-history').hidden = (id !== 'upload-page' || !state.user) && !$('history-dialog').open;
  window.scrollTo(0, 0);
}
function showError(message) { text('upload-error', message); $('upload-error').hidden = false; }
function setShootingMode(mode) {
  if (!['wheelchair', 'standing', 'seated_other'].includes(mode)) return;
  state.shootingMode = mode;
  text('mode-status', mode === 'standing' ? '已确认站姿投篮。' : mode === 'wheelchair' ? '已选择轮椅坐姿。坐姿分析尚未开放。' : '已选择其他坐姿。坐姿分析尚未开放。');
  if (mode !== 'standing') text('file-check', '坐姿分析尚未开放，当前视频不会按站姿分析。');
  else if (state.preflightResult) renderPreflight(state.preflightResult);
  else text('file-check', '未完成抽帧检查，请先确认拍摄画面。');
  $('mode-dialog').close(); updateAnalyzeEnabled();
}
function openModeDialog() {
  const labels = {seated:'画面可能是坐姿，请选择实际方式。坐姿不一定使用轮椅。', standing:'画面可能是站姿。请确认，或选择其他方式。', unknown:'画面暂时无法判断，请直接选择实际方式。'};
  text('mode-hint', labels[state.modeHint] || labels.unknown);
  text('confirm-standing', state.modeHint === 'standing' ? '确认站姿投篮' : '站姿投篮');
  $('confirm-standing').classList.toggle('dark',state.modeHint === 'standing');
  $('confirm-standing').classList.toggle('subtle',state.modeHint !== 'standing');
  if (!$('mode-dialog').open) $('mode-dialog').showModal();
}
$('confirm-wheelchair').addEventListener('click', () => setShootingMode('wheelchair'));
$('confirm-standing').addEventListener('click', () => setShootingMode('standing'));
$('confirm-seated-other').addEventListener('click', () => setShootingMode('seated_other'));
$('mode-later').addEventListener('click', () => $('mode-dialog').close());
$('change-mode').addEventListener('click', openModeDialog);
function clearFile() {
  state.selectionGeneration++; state.checkController?.abort(); state.checkController=null;
  state.shootingMode = (state.selectedSport && state.selectedSport !== 'basketball') ? 'standing' : null;
  state.preflightResult=null; state.modeHint='unknown';
  state.clipPreview=null; text('clip-preview-status','');
  state.clip=null; state.clipDirty=false; state.subjectPoint=null; state.subjectDraft=null; text('subject-status',''); if($('subject-dialog').open)$('subject-dialog').close(); $('clip-controls').hidden=true; $('clip-start').value=''; $('clip-end').value='';
  $('shooting-hand').value='auto';$('hand-control').hidden=true;
  if ($('mode-dialog').open) $('mode-dialog').close();
  $('change-mode').hidden=true; text('mode-status','');
  state.checkStatus='idle'; state.metadataReady=false; $('retry-check').hidden=true;
  $('file-preview').pause(); $('file-preview').removeAttribute('src'); $('file-preview').load();
  if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
  state.objectUrl = null; state.file = null; state.durationValid = true;
  $('file-input').value = ''; $('camera-input').value = '';
  $('file-selection').hidden = true; $('analyze-btn').disabled = true;
  $('choose-video').hidden = false; $('clear-file').hidden = true;
  $('upload-error').hidden = true; updateAnalyzeEnabled();
}
function selectFile(file) {
  clearFile();
  if (!file) return;
  if (!/\.(mp4|mov|avi|webm)$/i.test(file.name)) return showError('请选择 MP4、MOV、AVI 或 WEBM 视频。');
  if (!file.size || file.size > 100 * 1024 * 1024) return showError('请选择非空且不超过 100 MB 的视频；长视频请先裁剪。');
  state.file = file; state.objectUrl = URL.createObjectURL(file);
  state.checkStatus='waiting';
  text('file-check','正在读取视频，随后抽取 3 帧检查入镜情况。'); $('file-check').dataset.state='checking';
  text('file-name', file.name); text('file-meta', `${(file.size / 1024 / 1024).toFixed(1)} MB · 已选择`);
  $('file-preview').hidden = false; $('file-preview').src = state.objectUrl;
  $('file-selection').hidden = false; $('choose-video').hidden = true;
  const curMeta = typeof window.getCurrentSportAction === 'function' ? window.getCurrentSportAction() : null;
  const supportsHand = curMeta ? !!curMeta.action?.supports_hand : true;
  const handLabelEl = $('hand-control')?.querySelector('label');
  if (handLabelEl && curMeta?.action?.hand_label) handLabelEl.textContent = curMeta.action.hand_label;
  $('hand-control').hidden = !supportsHand;
  if (!state.shootingMode) {
    state.shootingMode = (curMeta?.action?.id === 'wheelchair_shooting') ? 'wheelchair' : 'standing';
  }
  $('clear-file').hidden = false; updateAnalyzeEnabled();
}
function updateAnalyzeEnabled() {
  const curMeta = typeof window.getCurrentSportAction === 'function' ? window.getCurrentSportAction() : null;
  const isBasketballShooting = !state.selectedSport || (state.selectedSport === 'basketball' && (!state.selectedAction || state.selectedAction === 'shooting'));
  let action;
  if (state.file && state.clipDirty) {
    action = {disabled:true,label:'请先检查所选片段'};
  } else if (state.file && !isBasketballShooting) {
    if (!state.durationValid) action = {disabled:false,label:'重新选择视频'};
    else if (!state.privacy) action = {disabled:true,label:'等待确认保存策略'};
    else action = {disabled:false,label:`开始分析${curMeta?.action?.short_name ? ' · ' + curMeta.action.short_name : ''} →`};
  } else {
    action = selectionAction(state.file, state.durationValid, state.checkStatus, !!state.privacy, state.shootingMode, !!state.subjectPoint);
  }
  $('analyze-btn').disabled=action.disabled; text('analyze-btn',action.label);
}
function selectionAction(file, durationValid, checkStatus, privacyReady, mode='standing', selectedSubject=false) {
  if(!file)return {disabled:true,label:'请先选择视频'};
  if(mode==='wheelchair' || mode==='seated_other')return {disabled:true,label:'坐姿分析暂未开放'};
  if(!durationValid || (checkStatus==='retake' && !selectedSubject))return {disabled:false,label:'重新选择视频'};
  if(!privacyReady)return {disabled:true,label:'等待确认保存策略'};
  if(!mode)return {disabled:true,label:'请先确认投篮方式'};
  if(checkStatus==='retake' && selectedSubject)return {disabled:false,label:'使用所选投篮者分析 →'};
  if(checkStatus==='ready')return {disabled:false,label:'分析这次投篮 →'};
  if(checkStatus==='unavailable')return {disabled:false,label:'仍然分析这次投篮 →'};
  return {disabled:true,label:checkStatus==='waiting'?'正在读取视频':'正在检查画面'};
}
function waitForMedia(video,event,signal) {
  return new Promise((resolve,reject)=>{
    const done=error=>{clearTimeout(timer);video.removeEventListener(event,success);video.removeEventListener('error',fail);signal.removeEventListener('abort',abort);error?reject(error):resolve();};
    const success=()=>done(),fail=()=>done(new Error('无法读取抽查画面')),abort=()=>done(new DOMException('已更换视频','AbortError'));
    const timer=setTimeout(()=>done(new Error('读取画面超时')),10000);
    video.addEventListener(event,success,{once:true});video.addEventListener('error',fail,{once:true});signal.addEventListener('abort',abort,{once:true});
    if(signal.aborted)abort();
  });
}
async function sampleFrames(url,signal,clip=null) {
  const video=document.createElement('video');video.muted=true;video.playsInline=true;video.preload='auto';
  try {
    const loaded=waitForMedia(video,'loadeddata',signal);video.src=url;video.load();await loaded;
    if(!numeric(video.duration) || video.duration<=0)throw new Error('未能读取时长');
    const canvas=document.createElement('canvas'),scale=Math.min(1,960/Math.max(video.videoWidth,video.videoHeight));
    canvas.width=Math.max(1,Math.round(video.videoWidth*scale));canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
    const context=canvas.getContext('2d'),frames=[];
    const start=clip?.start ?? 0, end=clip?.end ?? video.duration;
    for(const fraction of [0.15,0.5,0.85]) {
      const sought=waitForMedia(video,'seeked',signal);video.currentTime=start+(end-start)*fraction;await sought;
      if(signal.aborted)throw new DOMException('已更换视频','AbortError');
      context.drawImage(video,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.78));
      if(!blob || blob.size>300*1024)throw new Error('抽帧失败');frames.push(blob);
    }
    return frames;
  } finally {video.removeAttribute('src');video.load();}
}
function applyPreflight(result,generation,controller) {
  if(generation!==state.selectionGeneration || (controller && controller!==state.checkController))return false;
  if(!['ready','retake'].includes(result.status) || result.sample_count!==3 || !Array.isArray(result.issues))throw new Error('无法确认检查结果');
  state.checkStatus=result.status;state.preflightResult=result;
  state.modeHint=['seated','standing'].includes(result.mode_hint?.posture) ? result.mode_hint.posture : 'unknown';
  const isBasketball = !state.selectedSport || state.selectedSport === 'basketball';
  if (!isBasketball) {
    state.shootingMode = 'standing';
    renderPreflight(result);
    $('retry-check').hidden=false; $('change-mode').hidden=true; updateAnalyzeEnabled();
    return true;
  }
  const conflictingHint = (state.shootingMode==='standing' && state.modeHint==='seated') || (state.shootingMode && state.shootingMode!=='standing' && state.modeHint==='standing');
  if(conflictingHint){state.shootingMode=null;text('mode-status','新的画面提示与先前选择不同，请重新确认投篮方式。');}
  if(state.shootingMode !== 'wheelchair' && state.shootingMode !== 'seated_other')renderPreflight(result);
  else text('file-check', '轮椅模式的入镜检查和报告尚未完成验证，暂不能分析。');
  if(state.subjectPoint && result.status==='retake')text('subject-status','已指定投篮者；抽样检查未通过，请确认画面后继续，完整跟踪仍可能失败。');
  $('retry-check').hidden=false; $('change-mode').hidden=false;updateAnalyzeEnabled();
  if(!state.shootingMode)openModeDialog();return true;
}
function renderPreflight(result) {
  const note=$('file-check');note.dataset.state=result.status;
  note.innerHTML=`<p>${escapeHtml(result.summary)}</p>${result.issues.length?`<ul>${result.issues.map(issue=>`<li>${escapeHtml(issue)}</li>`).join('')}</ul>`:''}<p class="muted">${escapeHtml(result.limitations)}</p>`;
}
async function checkSelectedVideo() {
  if(!state.file || !state.durationValid || !state.metadataReady || !state.privacy || state.clipDirty)return;
  state.checkController?.abort();const controller=new AbortController(),generation=state.selectionGeneration;
  state.checkController=controller;state.checkStatus='checking';$('retry-check').hidden=true;
  $('file-check').dataset.state='checking';text('file-check','正在抽取 3 帧检查人数与入镜情况，完整视频尚未上传。如服务器忙，需要排队。');updateAnalyzeEnabled();
  const timer=setTimeout(()=>controller.abort(),90000);
  try {
    const frames=await sampleFrames(state.objectUrl,controller.signal,state.clip);
    if(generation!==state.selectionGeneration)return;
    const form=new FormData();frames.forEach((frame,index)=>form.append('frames',frame,`sample-${index}.jpg`));form.append('shooting_hand',$('shooting-hand').value || 'auto');
    const response=await fetch('/api/preflight',{method:'POST',body:form,signal:controller.signal});
    if(!response.ok){
      let detail='';try{const body=await response.json();detail=typeof body.detail==='string'?body.detail:'';}catch{}
      throw Object.assign(new Error(detail || '检查服务暂不可用'),{serverDetail:detail});
    }
    applyPreflight(await response.json(),generation,controller);
  } catch(error) {
    if(generation!==state.selectionGeneration || controller!==state.checkController)return;
    state.checkStatus='unavailable';$('file-check').dataset.state='unavailable';
    text('file-check', error?.serverDetail ? error.serverDetail : state.shootingMode && state.shootingMode!=='standing' ? '坐姿模式的入镜检查和报告尚未完成验证，暂不能分析。' : '未完成抽帧检查，尚不能确认人数和入镜情况。可重新检查，或自行确认侧面、全身、单人后继续；完整分析仍可能提示重拍。');
    $('retry-check').hidden=!state.metadataReady;
    const isBball = !state.selectedSport || state.selectedSport === 'basketball';
    $('change-mode').hidden = !isBball;
    updateAnalyzeEnabled();
    if(isBball && !state.shootingMode)openModeDialog();
  } finally {clearTimeout(timer);}
}
$('retry-check').addEventListener('click',checkSelectedVideo);
$('shooting-hand').addEventListener('change',()=>{
  if(!state.file)return;
  state.selectionGeneration++;state.checkController?.abort();state.checkController=null;
  state.preflightResult=null;state.checkStatus='waiting';$('retry-check').hidden=true;
  text('file-check',state.clipDirty?'投篮手已更改，请先检查所选片段。':'投篮手已更改，正在重新检查画面。');
  updateAnalyzeEnabled();if(!state.clipDirty)checkSelectedVideo();
});
function markClipDirty() {
  if(!state.file || !state.metadataReady)return;
  if(state.clipPreview){state.clipPreview=null;$('file-preview').pause();text('clip-preview-status','片段已修改，预览已停止。');}
  state.selectionGeneration++;state.checkController?.abort();state.checkController=null;
  state.clipDirty=true;state.subjectPoint=null;text('subject-status','');state.preflightResult=null;state.checkStatus='waiting';
  $('retry-check').hidden=true;$('upload-error').hidden=true;
  text('file-check','片段已修改。点击“检查所选片段”，检查后再开始分析。');updateAnalyzeEnabled();
}
function validateClip(startValue,endValue,duration) {
  if(startValue==='' || endValue==='')return null;
  const start=Number(startValue),end=Number(endValue);
  if(!numeric(start) || !numeric(end) || !numeric(duration) || start<0 || end>duration+0.001 || end-start<0.5)return null;
  return {start,end};
}
function clipPreviewPosition(clip,time) {
  if(!clip || !numeric(time))return 'none';
  if(time >= clip.end)return 'end';
  if(time < clip.start - 0.1)return 'outside';
  return 'inside';
}
$('preview-clip').addEventListener('click',()=>{
  const video=$('file-preview'),clip=validateClip($('clip-start').value,$('clip-end').value,video.duration);
  if(!clip){showError('请选择视频范围内、至少 0.5 秒的片段。');return;}
  $('upload-error').hidden=true;state.clipPreview=clip;video.currentTime=clip.start;
  text('clip-preview-status',`正在播放 ${seconds(clip.start)}–${seconds(clip.end)}。`);
  Promise.resolve(video.play()).catch(()=>{
    if(state.clipPreview!==clip)return;
    state.clipPreview=null;text('clip-preview-status','无法自动播放，请使用视频控件重试。');
  });
});
$('file-preview').addEventListener('timeupdate',()=>{
  const video=$('file-preview'),clip=state.clipPreview,position=clipPreviewPosition(clip,video.currentTime);
  if(position==='end'){state.clipPreview=null;video.pause();video.currentTime=clip.end;text('clip-preview-status','预览结束。播放不会自动分析；请检查所选片段，再点击下方分析按钮。');}
  else if(position==='outside'){state.clipPreview=null;video.pause();text('clip-preview-status','已离开所选片段，预览已停止。');}
});
$('file-preview').addEventListener('pause',()=>{
  if(state.clipPreview){state.clipPreview=null;text('clip-preview-status','片段预览已暂停。');}
});
['clip-start','clip-end'].forEach(id=>$(id).addEventListener('input',markClipDirty));
[['mark-start','clip-start'],['mark-end','clip-end']].forEach(([button,field])=>$(button).addEventListener('click',()=>{
  const time=$('file-preview').currentTime;if(!numeric(time))return;$(field).value=time.toFixed(2);markClipDirty();
}));
$('check-clip').addEventListener('click',()=>{
  const clip=validateClip($('clip-start').value,$('clip-end').value,$('file-preview').duration);
  if(!clip){showError('请选择视频范围内、至少 0.5 秒的片段。');return;}
  state.clip=clip;state.clipDirty=false;$('upload-error').hidden=true;checkSelectedVideo();updateAnalyzeEnabled();
});
function drawSubjectPoint() {
  const canvas=$('subject-canvas'), video=$('file-preview'), ctx=canvas.getContext('2d');
  ctx.drawImage(video,0,0,canvas.width,canvas.height);
  if(state.subjectDraft){const x=state.subjectDraft.x*canvas.width,y=state.subjectDraft.y*canvas.height;ctx.beginPath();ctx.arc(x,y,Math.max(8,canvas.width*.018),0,2*Math.PI);ctx.strokeStyle='#ff3b25';ctx.lineWidth=Math.max(3,canvas.width*.006);ctx.stroke();}
}
$('pick-subject').addEventListener('click',()=>{
  const video=$('file-preview'), clip=validateClip($('clip-start').value,$('clip-end').value,video.duration);
  if(!clip || !numeric(video.currentTime) || video.currentTime<clip.start || video.currentTime>=clip.end-0.5 || !video.videoWidth || !video.videoHeight){showError('请先将视频停在所选片段内的人物清晰画面，并在后面保留至少 0.5 秒动作。');return;}
  video.pause();state.subjectDraft=null;$('subject-confirm').disabled=true;
  const canvas=$('subject-canvas');canvas.width=video.videoWidth;canvas.height=video.videoHeight;
  try{drawSubjectPoint();text('subject-pick-status','点击投篮者身体；方向键也可移动选点，按回车确认位置。');$('subject-dialog').showModal();}
  catch{showError('无法读取当前视频画面，请尝试其他视频格式。');}
});
function setSubjectDraft(x,y){state.subjectDraft={x:Math.max(0,Math.min(1,x)),y:Math.max(0,Math.min(1,y))};drawSubjectPoint();$('subject-confirm').disabled=false;text('subject-pick-status','已标记，请确认标记在投篮者身体上。');}
$('subject-canvas').addEventListener('click',event=>{const rect=$('subject-canvas').getBoundingClientRect();if(rect.width && rect.height)setSubjectDraft((event.clientX-rect.left)/rect.width,(event.clientY-rect.top)/rect.height);});
$('subject-canvas').addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter'].includes(event.key))return;event.preventDefault();
  if(event.key==='Enter'){if(state.subjectDraft)$('subject-confirm').focus();return;}
  const p=state.subjectDraft || {x:.5,y:.5};setSubjectDraft(p.x+(event.key==='ArrowRight'?.02:event.key==='ArrowLeft'?-.02:0),p.y+(event.key==='ArrowDown'?.02:event.key==='ArrowUp'?-.02:0));
});
$('subject-cancel').addEventListener('click',()=>$('subject-dialog').close());
$('subject-confirm').addEventListener('click',()=>{
  if(!state.subjectDraft)return;const video=$('file-preview'), end=Number($('clip-end').value), start=video.currentTime;
  if(!numeric(start) || !numeric(end) || end-start<0.5){text('subject-pick-status','请重新选择，并在标记画面后保留至少 0.5 秒。');return;}
  $('clip-start').value=start.toFixed(3);markClipDirty();state.clip={start:Number(start.toFixed(3)),end};state.clipDirty=false;state.subjectPoint={...state.subjectDraft};
  text('subject-status',`已指定投篮者，将从 ${seconds(start)} 开始分析；请确认这之前没有要分析的动作。`);
  $('subject-dialog').close();checkSelectedVideo();updateAnalyzeEnabled();
});
$('mobile-tips-open').addEventListener('click',()=>$('mobile-tips-dialog').showModal());
$('mobile-tips-close').addEventListener('click',()=>$('mobile-tips-dialog').close());
$('album-btn').addEventListener('click', () => $('file-input').click());
let cameraStream=null, cameraRecorder=null, cameraChunks=[], cameraTimer=null, cameraCancelled=false, cameraRequestGeneration=0;
function releaseCamera() {
  if(cameraTimer)clearTimeout(cameraTimer);cameraTimer=null;
  if(cameraStream)cameraStream.getTracks().forEach(track=>track.stop());cameraStream=null;
  $('camera-preview').srcObject=null;
}
$('camera-btn').addEventListener('click',async()=>{
  if(typeof window.matchMedia==='function' && window.matchMedia('(max-width: 720px)').matches){$('camera-input').click();return;}
  if(!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder==='undefined'){showError('当前浏览器无法直接拍摄，请用手机拍摄后选择视频。');return;}
  const requestGeneration=++cameraRequestGeneration;cameraCancelled=false;cameraChunks=[];$('camera-record').disabled=true;$('camera-stop').hidden=true;$('camera-record').hidden=false;
  text('camera-status','正在启动摄像头…');$('camera-dialog').showModal();
  try {
    const stream=await navigator.mediaDevices.getUserMedia({video:true,audio:false});
    if(!$('camera-dialog').open || cameraCancelled || requestGeneration!==cameraRequestGeneration){stream.getTracks().forEach(track=>track.stop());return;}
    cameraStream=stream;$('camera-preview').srcObject=stream;$('camera-record').disabled=false;text('camera-status','摄像头已就绪，准备好后开始拍摄。');
  } catch {if($('camera-dialog').open && requestGeneration===cameraRequestGeneration)text('camera-status','无法使用摄像头。请检查权限或选择已有视频。');}
});
$('camera-record').addEventListener('click',()=>{
  if(!cameraStream || cameraRecorder)return;
  try {
    cameraChunks=[];cameraRecorder=new MediaRecorder(cameraStream);
    cameraRecorder.ondataavailable=event=>{if(event.data?.size)cameraChunks.push(event.data);};
    cameraRecorder.onerror=()=>{cameraCancelled=true;text('camera-status','拍摄失败，请重试或选择已有视频。');releaseCamera();};
    cameraRecorder.onstop=()=>{
      const mime=cameraRecorder?.mimeType || 'video/webm';cameraRecorder=null;releaseCamera();
      if(cameraCancelled || !cameraChunks.length)return;
      const ext=mime.includes('mp4')?'mp4':'webm';const file=new File(cameraChunks,`shot.${ext}`,{type:mime});cameraChunks=[];
      if($('camera-dialog').open)$('camera-dialog').close();selectFile(file);
    };
    cameraRecorder.start();$('camera-record').hidden=true;$('camera-stop').hidden=false;text('camera-status','正在拍摄，完成一次投篮后点击“完成拍摄”。最长 60 秒。');
    cameraTimer=setTimeout(()=>{if(cameraRecorder?.state==='recording')cameraRecorder.stop();},60000);
  } catch {cameraRecorder=null;text('camera-status','浏览器无法录制视频，请选择已有视频。');releaseCamera();}
});
$('camera-stop').addEventListener('click',()=>{if(cameraRecorder?.state==='recording')cameraRecorder.stop();});
$('camera-cancel').addEventListener('click',()=>$('camera-dialog').close());
$('camera-dialog').addEventListener('close',()=>{cameraRequestGeneration++;cameraCancelled=true;if(cameraRecorder?.state==='recording')cameraRecorder.stop();else releaseCamera();});
$('file-input').addEventListener('change', event => selectFile(event.target.files[0]));
$('camera-input').addEventListener('change', event => selectFile(event.target.files[0]));
$('clear-file').addEventListener('click', () => { clearFile(); $('file-input').click(); });
$('upload-zone').addEventListener('dragover', event => { event.preventDefault(); $('upload-zone').classList.add('dragging'); });
$('upload-zone').addEventListener('dragleave', () => $('upload-zone').classList.remove('dragging'));
$('upload-zone').addEventListener('drop', event => { event.preventDefault(); $('upload-zone').classList.remove('dragging'); selectFile(event.dataTransfer.files[0]); });
$('file-preview').addEventListener('loadedmetadata', () => {
  if (!state.file) return;
  const duration = $('file-preview').duration;
  text('file-meta', `${(state.file.size/1024/1024).toFixed(1)} MB · ${numeric(duration) ? seconds(duration) : '时长由后端读取'}`);
  state.durationValid = numeric(duration) && duration>=0.5 && duration<=60; state.metadataReady=true;
  if(state.durationValid){$('clip-start').value='0.00';$('clip-end').value=duration.toFixed(2);$('clip-controls').hidden=false;if($('clip-details'))$('clip-details').open=false;state.clip={start:0,end:Number(duration.toFixed(2))};state.clipDirty=false;}
  if (!state.durationValid) {state.checkStatus='retake';$('file-check').dataset.state='retake';text('file-check','请选择 0.5–60 秒的视频。');showError('视频时长不足 0.5 秒、超过 60 秒或无法读取。');}
  else {
    const isBball = !state.selectedSport || state.selectedSport === 'basketball';
    if (isBball) checkSelectedVideo();
    else { state.checkStatus='ready'; $('file-check').dataset.state='ready'; text('file-check','视频已就绪，后端将自动抓取关键帧并完成分析，直接点击下方“开始分析”即可。'); }
  }
  updateAnalyzeEnabled();
});
$('file-preview').addEventListener('error', () => {
  if (state.file) { state.checkController?.abort();state.clip=null;state.clipDirty=false;state.durationValid=true;$('clip-controls').hidden=true;state.checkStatus='unavailable';$('file-check').dataset.state='unavailable';$('retry-check').hidden=true;const isBball = !state.selectedSport || state.selectedSport === 'basketball';$('change-mode').hidden=!isBball;updateAnalyzeEnabled();text('file-check','当前编码不能在浏览器中预览，可直接提交由后端自动抽帧完成完整分析。');$('file-preview').hidden = true; text('file-meta', `${(state.file.size/1024/1024).toFixed(1)} MB · 当前浏览器不能预览此编码，可直接提交后端分析；推荐使用 H.264 编码的 MP4。`);if(isBball && !state.shootingMode)openModeDialog(); }
});

function beginLoading() {
  $('file-preview').pause(); showPage('loading-page'); state.started = Date.now();
  clearInterval(state.timer); state.timer = setInterval(() => text('elapsed', `已等待 ${Math.floor((Date.now()-state.started)/1000)} 秒`), 1000);
  $('connection-note').hidden = true; updateStage({stage:'queued',stage_label:'正在上传视频'});
}
function queueNoteText(queue) {
  if (!queue) return '';
  const wait = queue.estimated_wait_seconds;
  const waitText = wait === null || wait === undefined ? '完成时间暂估不出'
    : wait < 60 ? '预计 1 分钟内轮到' : `预计约 ${Math.round(wait / 60)} 分钟轮到`;
  if (!queue.ahead) return `已排到第 1 位，${waitText}。`;
  return `排队第 ${queue.position} 位，前面还有 ${queue.ahead} 个视频，${waitText}。这是按最近几次分析耗时估算的，视频长度不同会有偏差。`;
}
function updateStage(task) {
  text('stage-title', task.stage_label || '等待分析');
  const index = stages.indexOf(task.stage);
  document.querySelectorAll('#stage-list li').forEach((item, i) => { item.classList.toggle('done', i < index); item.classList.toggle('current', i === index); });
  const done = task.processed_frames, total = task.total_frames;
  const queueNote = queueNoteText(task.queue);
  const waiting = task.stage === 'queued' || task.status === 'uploaded';
  text('stage-detail', numeric(done) && numeric(total) && total > 0 ? `已处理 ${done} / ${total} 帧（当前阶段）`
    : waiting ? (queueNote || '上传完成后，分析会在服务器排队继续。')
    : '这一步没有可用的帧数进度。');
}
function upload(file) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest(); xhr.open('POST', '/api/analyze'); xhr.timeout = 120000;
    xhr.upload.onprogress = event => { if (event.lengthComputable) {text('stage-title',event.loaded===event.total?'视频已发送，等待服务器确认':`正在上传 ${Math.floor(event.loaded/event.total*100)}%`);text('stage-detail', `已发送 ${(event.loaded/1024/1024).toFixed(1)} / ${(event.total/1024/1024).toFixed(1)} MB`);} };
    xhr.onload = () => {
      let data; try { data = JSON.parse(xhr.responseText); } catch { return reject(new Error('服务器返回了无法读取的响应')); }
      if (xhr.status >= 200 && xhr.status < 300 && data.task_id) resolve(data);
      else reject(new Error(typeof data.detail === 'string' ? data.detail : '上传未完成'));
    };
    xhr.onerror = () => reject(new Error('上传连接中断，请重试')); xhr.ontimeout = () => reject(new Error('上传超时，请裁剪或压缩视频后重试'));
    const form = new FormData(); form.append('file', file); form.append('sport', state.selectedSport || 'basketball'); if(state.selectedAction)form.append('action', state.selectedAction); if(state.selectedSport==='fitness_test'){const g=$('fitness-gender')?.value; const gg=$('fitness-grade')?.value; if(g)form.append('gender',g); if(gg)form.append('grade_group',gg);} if(state.clip){form.append('clip_start',String(state.clip.start));form.append('clip_end',String(state.clip.end));} form.append('shooting_hand',$('shooting-hand').value || 'auto'); if(state.subjectPoint){form.append('subject_x',String(state.subjectPoint.x));form.append('subject_y',String(state.subjectPoint.y));} xhr.send(form);
  });
}
function failureView(task,kind='analysis') {
  if(kind==='connection')return {title:'暂时连不上分析服务',reason:'视频可能仍在服务器分析，当前无法确认结果。',note:'恢复连接后可继续查看；不需要重复上传。',reconnect:true,camera:false};
  if(kind==='missing')return {title:'这份分析已不可用',reason:'记录可能已经到期或被删除。请重新选择视频。',note:'原视频仍保留在你的设备上。',reconnect:false,camera:false};
  const reasons={
    person_not_detected:'未能识别到清晰的人体动作。请确认人物入镜、光线充足后重新拍摄。',
    subject_selection_invalid:'无法在所选首帧确认投篮者，请暂停到人物清晰的画面并重新选择。',
    subject_ambiguous:'画面中无法稳定区分投篮者。请固定机位，让投篮者更清晰，并尽量避开其他近处人物。',
    pose_unreliable:'可用动作画面不足。请保留完整投篮过程，确保全身入镜且无遮挡后重新拍摄。',
    invalid_clip:'所选片段无法读取或超出视频范围，请重新选择片段或转换视频格式。',
    video_unreadable:'这段视频无法读取，请转为普通 MP4 后重试。',
    video_too_long:'视频超过 60 秒，请裁出一次完整投篮后重新选择。',
    service_restarted:'服务重启中断了这次分析，请重新选择视频。',
  };
  return {title:'本次分析未完成',reason:reasons[task.error_code] || '分析服务暂时未能完成处理，请稍后再试。',
    note:'本次视频未生成评分。'+(task.expires_at?`内容保留至 ${dateTime(task.expires_at)}。`:''),
    reconnect:false,camera:['person_not_detected','subject_ambiguous','pose_unreliable'].includes(task.error_code)};
}
function showFailure(task,kind='analysis') {
  clearInterval(state.timer);const view=failureView(task,kind);
  text('failure-title',view.title);text('failure-reason',view.reason);text('failure-note',view.note);
  $('failure-reconnect').hidden=!view.reconnect;$('failure-camera').hidden=!view.camera;
  $('failure-delete').hidden=kind==='missing' || !(getDeleteToken(state.task) || state.taskInfo?.owned_by_current_user);
  showPage('failure-page');
}
$('failure-select').addEventListener('click',()=>{returnToUpload();$('file-input').click();});
$('failure-camera').addEventListener('click',()=>{returnToUpload();$('camera-input').click();});
$('failure-home').addEventListener('click',returnToUpload);
$('failure-delete').addEventListener('click',()=>openDelete(state.task));
$('failure-reconnect').addEventListener('click',()=>{if(!state.task)return;beginLoading();poll(state.task,++state.generation);});
async function poll(taskId, generation) {
  let failures = 0;
  while (generation === state.generation) {
    try {
      const response = await fetch(`/api/result/${encodeURIComponent(taskId)}`, {signal:AbortSignal.timeout(20000),cache:'no-store'});
      const data = await response.json();
      if (generation !== state.generation) return;
      if(response.status===404){showFailure(data,'missing');return;}
      if(!response.ok)throw new Error('暂时无法查询分析状态');
      failures = 0; $('connection-note').hidden = true; state.taskInfo = data; updateStage(data);
      if (data.status === 'done') { clearInterval(state.timer); showResult(data.report, taskId); return; }
      if (data.status === 'error') {showFailure(data);return;}
    } catch(error) {
      if (generation !== state.generation) return;
      if (++failures >= 4) {showFailure(state.taskInfo || {},'connection');return;}
      $('connection-note').hidden = false; text('connection-note', '连接暂时中断，正在重试。已上传的分析任务仍由服务器处理。');
    }
    await new Promise(resolve => setTimeout(resolve, 650));
  }
}
$('analyze-btn').addEventListener('click', async () => {
  if (!state.file || $('analyze-btn').disabled) return;
  if(!state.durationValid || (state.checkStatus==='retake' && !state.subjectPoint)){$('file-input').click();return;}
  if (state.shootingMode !== 'standing') return;
  beginLoading(); const generation = ++state.generation;
  try {
    const task = await upload(state.file); state.task = task.task_id; state.taskInfo = task; rememberTask(task);
    history.replaceState(null, '', `#task=${encodeURIComponent(task.task_id)}`); await poll(task.task_id, generation);
  } catch(error) { clearInterval(state.timer); showPage('upload-page'); showError(error.message); }
});
async function returnToHome() {
  if (state.role === 'coach') { await renderCoachHome(); showPage('coach-page'); return; }
  if (state.user) { await showStudentHome(); return; }
  returnToUpload();
}
async function renderCoachHome() {
  const list = $('coach-classes'); if (!list) return;
  list.innerHTML = '<p class="small muted">正在加载班级…</p>';
  try {
    const response = await fetch('/api/classes', {cache:'no-store'});
    if (!response.ok) throw new Error();
    const owned = (await response.json()).classes.filter(item => item.role === 'teacher');
    list.innerHTML = owned.length ? owned.map(item => `<article class="coach-class"><div><h2>${escapeHtml(item.name)}</h2><p class="small muted">班级邀请码 <code>${escapeHtml(item.invite_code)}</code></p></div><button class="button subtle" data-coach-open="${escapeHtml(item.id)}" type="button">进入班级</button></article>`).join('')
      : '<p class="empty-note">还没有班级。点下面「新建班级」，创建后会自动出现在这里。</p>';
  } catch { list.innerHTML = '<p class="empty-note">班级暂时加载不出来，请刷新重试。</p>'; }
}
$('coach-classes')?.addEventListener('click', event => {
  const open = event.target.closest('[data-coach-open]');
  if (open) openClassPage(open.dataset.coachOpen);
});
$('coach-new-class')?.addEventListener('click', () => { if ($('new-class-dialog') && !$('new-class-dialog').open) $('new-class-dialog').showModal(); });
$('coach-to-shoot')?.addEventListener('click', () => returnToUpload());

function returnToUpload() {
  state.generation++; clearInterval(state.timer); $('result-video').pause(); $('standard-video').pause();
  if ($('sync-original')) $('sync-original').pause();
  if (state.chart) { state.chart.dispose(); state.chart = null; }
  state.report = null; state.task = null; state.taskInfo = null;
  ['result-video','standard-video','sync-original'].forEach(id=>{const el=$(id); if(el){el.removeAttribute('src');el.removeAttribute('data-src');el.load();}});
  $('keyframe-image').removeAttribute('src');
  history.replaceState(null, '', location.pathname); clearFile(); showPage('upload-page'); loadRecent();
}
$('back-btn').addEventListener('click', returnToUpload);

function practiceText(report) {
  if (isLowQuality(report)) return '把机位固定住，确保头、投篮手腕和脚都入镜，人物占据画面主体，再拍一次完整投篮。';
  return report.primary_issue?.suggestion || '保持相同机位、距离和投篮方式，再拍几次完整动作；先比较重复性，再调整单个动作。';
}
function bandText(row) {
  const band = row.reference_band;
  if (!Array.isArray(band)) return '';
  const ratio = row.unit === '躯干比', digits = ratio ? 2 : 0, suffix = ratio ? '' : '°';
  const hasLo = band[0] !== null && band[0] !== undefined, hasHi = band[1] !== null && band[1] !== undefined;
  if (hasLo && hasHi) return `（参考 ${number(band[0],digits)}–${number(band[1],digits)}${suffix}）`;
  if (hasLo) return `（参考 ≥${number(band[0],digits)}${suffix}）`;
  if (hasHi) return `（参考 ≤${number(band[1],digits)}${suffix}）`;
  return '';
}
function measuredRows(report) {
  return (report.measurement_details || []).filter(row => row.available && row.value !== null && row.value !== undefined);
}
function measuredItems(report, limit = 12) {
  return measuredRows(report).slice(0, limit).map(row =>
    `${row.label} ${number(row.value, row.unit === '躯干比' ? 2 : 1)}${row.unit === '躯干比' ? '' : row.unit}${bandText(row)}`);
}
function renderScore(report) {
  const card = $('score-card'); if (!card) return;
  const view = report?.score;
  let overall = view && view.available ? view.overall : report?.overall_score;
  if (isLowQuality(report) || overall === null || overall === undefined) { card.hidden = true; return; }
  overall = Math.round(overall);
  const scoreCaption = report?.scoring_method?.overall_label || '规则得分';
  const ball = report.ball;
  const ballSummary = ball && ball.reliability === 'low' ? '命中率偏低，仅供参考' : '';
  const rows = measuredRows(report).filter(row => row.score !== null && row.score !== undefined);
  const weakest = rows.slice().sort((a, b) => a.score - b.score).slice(0, 2)
    .map(row => `${row.label} ${Math.round(row.score)} 分`);
  card.hidden = false;
  card.innerHTML = `<div class="score-main"><p class="score-caption">${escapeHtml(scoreCaption)}</p>
      <p class="score-value"><strong>${overall}</strong><span>／100</span></p></div>
    <div class="score-side">
    ${weakest.length ? `<div class="score-note"><span style="display:block">最弱两项</span>${weakest.map(item => `<span style="display:block;white-space:nowrap">${escapeHtml(item)}</span>`).join('')}</div>` : ''}${ballSummary ? `<p class="score-ball small muted" style="margin:8px 0 0;line-height:1.5">${escapeHtml(ballSummary)}</p>` : ''}</div>`;
}
function renderCoachNote() {
  const card = $('coach-note-card'); if (!card) return;
  const note = state.taskInfo?.coach_note;
  if (!note || !note.note) { card.hidden = true; card.innerHTML = ''; return; }
  card.hidden = false;
  card.innerHTML = `<p class="coach-note-label">教练批注${note.class_name ? ` · ${escapeHtml(note.class_name)}` : ''}</p>`
    + `<p class="coach-note-text">${escapeHtml(note.note)}</p>`;
}
function renderLead(report) {
  const low = isLowQuality(report), issue = report.primary_issue;
  const quality = report.detection_quality || {};
  const shortSegment = report.source_segment && report.source_segment.end_time - report.source_segment.start_time < 2;
  const measured = measuredRows(report);
  renderCoachNote();
  if (state.task) markCoachNoteSeen(state.task);
  renderScore(report);
  if (low) {
    text('lead-label', '先确认画面');
    text('lead-title', '这段暂不能判断动作');
    text('lead-observation', `有效骨骼帧 ${quality.usable_frames ?? '—'} / ${quality.total_frames ?? '—'}，出手候选强度 ${number(report.release_confidence,2)}。当前结果不足以给出可靠的动作优先级。`);
  } else if (issue) {
    text('lead-label', '优先复核');
    text('lead-title', `先看${issue.title}`);
    text('lead-observation', issue.detail);
  } else {
    // 没有触发规则时，主内容必须是实测数值本身；只写"没发现偏差"等于什么都没说。
    text('lead-label', '本段实测');
    text('lead-title', measured.length ? '没有发现明显问题' : '没有测到可用数值');
    const obsBox = $('lead-observation');
    if (obsBox) {
      if (measured.length) {
        obsBox.innerHTML = '<span style="display:block;margin-bottom:6px">这次测到 ' + measured.length + ' 项</span>'
          + measuredItems(report).map(item => '<span style="display:block;padding:3px 0;white-space:nowrap">' + escapeHtml(item) + '</span>').join('');
      } else {
        obsBox.textContent = '这一段没有可用的测量值，可能是选段里没有完整动作，或人物在画面中太小、被遮挡。';
      }
    }
  }
  $('lead-title').classList.toggle('quiet', !low && !issue);
  text('practice-label', low ? '下一步' : '复拍时可参考'); text('lead-practice', low && shortSegment ? '所选片段较短。可以先扩大选段，保留准备、出手和跟随动作后重新分析；如果仍无法判断，再调整机位拍摄。' : practiceText(report));
  text('keyframe-time', `${seconds(report.release_time)} / 帧 ${report.release_frame}`);
  $('keyframe-image').hidden = !report.keyframe_image;
  if (report.keyframe_image) $('keyframe-image').src = `/api/frame/${encodeURIComponent(report.keyframe_image)}`;
  const segment=report.source_segment;
  // 手别不再显示：后端字段记录的是画面左右侧（LEFT_WRIST/RIGHT_WRIST），
  // 不是投篮者的解剖学手别；正面机位下两者相反，写出来只会误导。
  text('report-meta', `${number(report.fps,0)} fps · ${report.total_frames} 帧${segment ? ` · 原视频 ${seconds(segment.start_time)}–${seconds(segment.end_time)}；报告时间从片段开始计` : ''}`);
  const canDelete=!!getDeleteToken(state.task) || !!state.taskInfo?.owned_by_current_user;
  text('report-retention', state.taskInfo?.expires_at ? `本次内容保留至 ${dateTime(state.taskInfo.expires_at)}；${canDelete?'可在这里提前删除':'仅上传时的浏览器可提前删除'}。` : '');
  const deleteBtn = $('delete-current');
  if (deleteBtn) deleteBtn.hidden = !canDelete;
}
function renderIssues(report) {
  if (isLowQuality(report)) { $('issues-list').innerHTML = '<p class="empty-note">先检查选段是否包含完整动作；必要时再调整拍摄条件。这段不按分数排列动作问题，也不把骨架抖动直接解释为动作错误。</p>'; return; }
  const issues = (report.issues || []).filter(issue => issue.type !== 'quality');
  const rows = measuredRows(report);
  const emptyState = rows.length
    ? `<p class="empty-note">本段没有触发规则偏差，下面是这次实际测到的全部数值：</p>
       <ul class="measured-list">${rows.map(row => `<li>${escapeHtml(row.label)}：${escapeHtml(String(number(row.value, row.unit === '躯干比' ? 2 : 1)))}${escapeHtml(row.unit === '躯干比' ? '' : row.unit)}${escapeHtml(bandText(row))}</li>`).join('')}</ul>`
    : '<p class="empty-note">当前没有可用的测量值，保持机位复拍，观察动作是否稳定重复。</p>';
  $('issues-list').innerHTML = issues.length ? issues.slice(0,3).map((issue,index) => `<article class="issue-row"><span class="issue-number" aria-hidden="true"><svg viewBox="0 0 40 40" class="ball-icon" role="presentation"><circle cx="20" cy="20" r="18" fill="#e07a2e"/><path d="M2 20h36M20 2v36" stroke="#8a3b0e" stroke-width="1.5" fill="none"/><path d="M6.5 6.5c8 6 21 6 27 0M6.5 33.5c8-6 21-6 27 0" stroke="#8a3b0e" stroke-width="1.5" fill="none"/><text x="20" y="26.5" text-anchor="middle" font-size="17" font-weight="700" fill="#fff" font-family="system-ui,sans-serif">${index+1}</text></svg></span><div><h3>${escapeHtml(issue.title)}</h3><p class="observation">${escapeHtml(issue.detail)}</p><p class="issue-suggestion">${escapeHtml(issue.suggestion)}</p><p class="window-description muted">计算所用片段：${escapeHtml(windowText(issue.evidence_window))}${issue.evidence_window && issue.evidence_window.start_frame != null ? `（帧 ${issue.evidence_window.start_frame}–${issue.evidence_window.end_frame}）` : ''}</p>${issue.limitation ? `<p class="small muted">局限：${escapeHtml(issue.limitation)}</p>` : ''}</div><button class="button subtle" data-issue="${escapeHtml(issue.type)}" type="button">查看取样片段</button></article>`).join('') : emptyState;
}
function renderMethod(report) {
  if (typeof renderJointScores === 'function') renderJointScores(report);
  const low = isLowQuality(report), method = report.scoring_method || {};
  const quality = report.detection_quality || {};
  const descriptions = {elbow_extension:'估计出手附近的肘角',knee_extension:'估计出手附近的膝角',forearm_angle:'估计出手附近的前臂方向',torso_stability:'估计出手附近的躯干倾斜',jump_height:'髋部竖直位移与躯干长度的比例，不是离地高度',release_height:'腕肩高度差与躯干长度的比例',follow_through:'根据出手候选后的短窗口复核手臂位置',smoothness:'扣除匀速伸展后，出手窗口内肘角的抖动中位数；反映骨骼点稳定程度，受帧率和漏检影响'};
  $('score-explanation').innerHTML = '<p class="method-note">当前规则和模板尚未经过真实训练效果校准，暂不展示综合分、单项分和模板相似度。下方数值是二维画面估算，不能单独判断动作好坏。</p>';
  $('measurement-rows').innerHTML = (report.measurement_details || []).map(row => `<tr><td><button class="text-button" type="button" data-metric="${escapeHtml(row.key)}">${escapeHtml(row.label)}</button></td><td>${row.unit === '分档' ? '无独立测量值' : numeric(row.value) ? `${number(row.value, row.unit === '躯干比' ? 2 : 1)} ${escapeHtml(row.unit)}` : '未测得'}${low ? '<br><span class="muted">低质量估计</span>' : ''}</td><td>${escapeHtml(windowText(row.window))}</td><td>${escapeHtml(descriptions[row.key] || '结合原视频复核')}</td></tr>`).join('');
  text('quality-explanation', `有效骨骼帧 ${quality.usable_frames ?? '—'}/${quality.total_frames ?? '—'}；关键点平均模型置信度 ${number(quality.avg_confidence,2)}；出手候选强度 ${number(report.release_confidence,2)}。${method.release_description || ''} ${method.quality_description || ''}`);
}

function referenceTime(userTime, report) {
  return userTime - report.release_time + (report.reference?.release_time || 0);
}
function syncReference() {
  if (!state.report) return;
  const primary = $('result-video'), secondary = $('standard-video');
  const time = primary.currentTime || 0, target = referenceTime(time,state.report);
  text('time-readout', `${seconds(time)} · 帧 ${Math.round(time * state.report.fps)}`);
  $('video-seek').value = time;
  if (numeric(secondary.duration) && secondary.duration > 0) {
    const outside = target < 0 || target >= secondary.duration;
    const bounded = Math.max(0, Math.min(secondary.duration - 0.001,target));
    if (Math.abs(secondary.currentTime-bounded) > 0.06) secondary.currentTime = bounded;
    secondary.playbackRate = primary.playbackRate;
    if (outside || primary.paused) secondary.pause();
    else if (secondary.paused) secondary.play().catch(() => {});
    text('alignment-state', outside ? '模板已到片段边界' : '双方估计出手时刻已对齐');
  }
  updateCurveReading(time); updateCursor(time);
}
function seek(time, scroll=false) {
  if (!state.report) return;
  const video = $('result-video'); video.pause();
  const max = numeric(video.duration) ? Math.max(0,video.duration-1/state.report.fps) : (state.report.total_frames-1)/state.report.fps;
  const target = Math.max(0,Math.min(max,time));
  if (video.readyState >= 1) { video.currentTime = target; syncReference(); }
  else state.pendingSeek = target;
  if (scroll) $('video-review').scrollIntoView({behavior:'auto',block:'start'});
}

// 视频一旦能播，就把“无法播放”的提示收起
(function bindVideoErrorReset() {
  if (typeof document === 'undefined' || !document.getElementById) return;
  const video = document.getElementById('result-video');
  if (!video || video.dataset.errorResetBound) return;
  video.dataset.errorResetBound = '1';
  const clear = () => {
    const box = document.getElementById('video-error');
    if (box) { box.hidden = true; box.textContent = ''; }
  };
  ['playing', 'canplay', 'loadeddata'].forEach(name => video.addEventListener(name, clear));
  video.addEventListener('error', () => {
    const box = document.getElementById('video-error');
    if (box && video.currentSrc) { box.hidden = false; }
  });
})();
function setupVideos(report, taskId) {
  const primary = $('result-video'), reference = $('standard-video'), original = $('sync-original');
  primary.pause(); reference.pause(); if (original) original.pause();
  state.pendingSeek = report.release_time;
  const wantAnnotated = `/api/video/${encodeURIComponent(report.annotated_video || taskId + '.mp4')}`;
  primary.src = wantAnnotated;
  primary.setAttribute('data-src', wantAnnotated);
  if (original && taskId) {
    const wantOriginal = `/api/source/${encodeURIComponent(taskId)}`;
    const clipStart = (report.source_segment && report.source_segment.start_time) || 0;
    const releaseAt = Math.max(0.1, Number(report.release_time) || 0.5);
    original.setAttribute('data-src', wantOriginal);
    original.src = wantOriginal;
    original.load();
    original.addEventListener('loadedmetadata', () => {
      const target = Math.min(releaseAt + clipStart, Math.max(0.1, (original.duration || 2) - 0.1));
      try { original.currentTime = target; } catch (e) {}
    }, { once: true });
  }
  const referenceName = report.reference?.video || report.standard_reference_video;
  if (referenceName) {
    reference.src = `/api/video/${encodeURIComponent(referenceName)}`;
  } else {
    reference.removeAttribute('src');
    reference.load();
  }
  text('user-video-label', '骨架标注'); text('reference-kind', report.reference?.is_simulated ? '模拟动画 · 非真人录像' : '参考视频 · 机位未配准');
  text('reference-note', `${report.reference?.name || '动作模板'}。${report.reference?.is_simulated ? '由预设角度曲线生成，不是球星实拍或经验证的标准动作。' : '请确认参考来源和拍摄视角。'}`);
  $('video-seek').max = Math.max(0,(report.total_frames-1)/report.fps); $('video-seek').step = 1/report.fps;
  $('speed-selector').value = '1'; primary.playbackRate = 1; if (original) original.playbackRate = 1; $('video-error').hidden = true;
  ['user','reference'].forEach(name => { $(name+'-zoom').value = '1'; $(name+'-zoom-value').value = '1.0×'; });
  primary.style.transform = reference.style.transform = 'scale(1)';
}
$('result-video').addEventListener('loadedmetadata', () => { if (state.pendingSeek !== null) { const target=state.pendingSeek; state.pendingSeek=null; seek(target); } });
$('standard-video').addEventListener('loadedmetadata', syncReference);
['timeupdate','seeked','seeking','ratechange'].forEach(event => $('result-video').addEventListener(event,syncReference));
$('result-video').addEventListener('play', () => { text('play-pause','暂停'); syncReference(); });
$('result-video').addEventListener('pause', () => { text('play-pause','播放'); $('standard-video').pause(); });
['result-video','standard-video'].forEach(id => $(id).addEventListener('error', () => { if (state.report) { $('video-error').hidden=false; text('video-error','视频暂时无法播放。可以继续检查关键帧与测量值；请确认服务器视频编码和文件是否完整。'); } }));
$('play-pause').addEventListener('click', () => { const video=$('result-video'); if(video.paused) video.play().catch(() => { $('video-error').hidden=false; text('video-error','无法开始播放，请稍后重试或检查视频编码。'); }); else video.pause(); });
$('previous-frame').addEventListener('click', () => seek($('result-video').currentTime-1/state.report.fps));
$('next-frame').addEventListener('click', () => seek($('result-video').currentTime+1/state.report.fps));
$('video-seek').addEventListener('input', event => seek(Number(event.target.value)));
$('jump-release').addEventListener('click', () => seek(state.report.release_time,true));
$('speed-selector').addEventListener('change',event => { $('result-video').playbackRate=Number(event.target.value); });
[['user','result-video'],['reference','standard-video']].forEach(([name,id]) => $(name+'-zoom').addEventListener('input',event => { const value=Number(event.target.value); $(id).style.transform=`scale(${value})`; $(name+'-zoom-value').value=value.toFixed(1)+'×'; }));

function selectedRow() {
  return (state.report?.measurement_details || []).find(row => row.angle_key===state.angle && !['smoothness','follow_through'].includes(row.key));
}
function nearestIndex(times,time) {
  let lo=0,hi=times.length-1;
  while(lo<hi){const mid=Math.floor((lo+hi)/2);if(times[mid]<time)lo=mid+1;else hi=mid;}
  if(lo>0 && Math.abs(times[lo-1]-time)<Math.abs(times[lo]-time))lo--;
  return lo;
}
function updateCurveReading(time) {
  if(!state.report)return;
  const timeline=state.report.angle_timeline || {},times=timeline.time || [],index=nearestIndex(times,time);
  const value=timeline[state.angle]?.[index], measuredTime=times[index];
  text('curve-reading', `${angleNames[state.angle]}：${number(value)}° · 取样时间 ${seconds(measuredTime)}${numeric(measuredTime)&&Math.abs(measuredTime-time)>0.2 ? '（附近有漏检，仅显示最近有效帧）' : ''}${isLowQuality(state.report) ? ' · 检测质量不足，先对照原画面' : ''}`);
}
function cursorLines(time) {
  return [{name:'估计出手',xAxis:state.report.release_time,lineStyle:{color:'#b64229',type:'dashed',width:1},label:{formatter:'估计出手',position:'insideEndTop',fontSize:10}},
    {name:'当前帧',xAxis:time,lineStyle:{color:'#30363a',type:'solid',width:1},label:{show:false}}];
}
function updateCursor(time) {
  if(state.chart && state.report)state.chart.setOption({series:[{id:'actual',markLine:{data:cursorLines(time)}}]});
}
function renderChart() {
  if(state.chart)state.chart.dispose();
  if(!window.echarts){$('angle-chart').textContent='曲线组件未能加载，测量值仍可在下方表格中查看。';return;}
  const report=state.report,timeline=report.angle_timeline || {},times=timeline.time || [], row=selectedRow();
  const actual=times.map((time,i)=>[time,timeline[state.angle]?.[i] ?? null]);
  const reference=report.reference || {},refAngles=reference.angles?.[state.angle] || [];
  const template=refAngles.map((value,i)=>[i/(reference.fps||30)-(reference.release_time||0)+report.release_time,value]);
  const markAreas=[];
  if(row?.window && row.reference_band && !isLowQuality(report))markAreas.push([{xAxis:row.window.start_time,yAxis:row.reference_band[0]},{xAxis:row.window.end_time,yAxis:row.reference_band[1]}]);
  const rowsMap = (report.curve_labels && Object.keys(report.curve_labels).length)
    ? Object.entries(report.curve_labels).map(([k, lbl]) => [lbl, k])
    : [['肘关节','elbow'],['膝关节','knee'],['大臂仰角','forearm'],['躯干前后倾','torso']];
  state.chart=echarts.init($('angle-chart'));
  state.chart.setOption({animation:false,grid:{top:22,right:20,bottom:38,left:46},
    tooltip:{trigger:'axis',confine:true,backgroundColor:'#fff',borderColor:'#dce0e3',textStyle:{color:'#202326',fontSize:12},formatter:entries=>{
        const t=Number(entries?.[0]?.axisValue)||0,idx=nearestIndex(times,t);
        const rows=rowsMap
          .map(([label,key])=>{const v=timeline[key]?.[idx];return `${label}：${v==null?'—':number(v)}`;});
        return `${number(t,2)} 秒<br>`+rows.join('<br>');}},
    xAxis:{type:'value',min:0,max:Math.max(report.total_frames/report.fps,times.at(-1)||1),axisLabel:{formatter:value=>`${number(value,1)}s`,color:'#62686d',fontSize:10},axisLine:{lineStyle:{color:'#dce0e3'}},splitLine:{show:false}},
    yAxis:{type:'value',name:(state.angle==='wrist_speed'?'速度':state.angle==='ankle_lift'?'抬高 %':'角度 / °'),nameTextStyle:{fontSize:10,color:'#62686d'},min:(state.angle==='wrist_speed'||state.angle==='ankle_lift')?0:(state.angle==='forearm'||state.angle==='platform'?-180:state.angle==='torso'?-90:0),max:(state.angle==='wrist_speed'||state.angle==='ankle_lift')?null:(state.angle==='torso'?90:180),axisLabel:{color:'#62686d',fontSize:10},splitLine:{lineStyle:{color:'#edf0f2'}}},
    series:[{id:'actual',name:'你的角度',type:'line',data:actual,showSymbol:false,connectNulls:false,lineStyle:{color:'#b64229',width:2},itemStyle:{color:'#b64229'},markLine:{silent:true,symbol:'none',data:cursorLines($('result-video').currentTime||report.release_time)},markArea:{silent:true,itemStyle:{color:'#f2e4db',opacity:0.6},data:markAreas}},
      {name:'模板角度',type:'line',data:template,showSymbol:false,silent:false,lineStyle:{color:'#70777c',width:1.5,type:'dashed'},itemStyle:{color:'#70777c'}}]});
  state.chart.getZr().on('click',event=>{if(!state.chart.containPixel('grid',[event.offsetX,event.offsetY]))return;const point=state.chart.convertFromPixel({gridIndex:0},[event.offsetX,event.offsetY]);if(numeric(point?.[0]))seek(point[0]);});
  updateCurveReading($('result-video').currentTime||report.release_time);
}
function selectAngle(angle) {
  if(!angleNames[angle])return;
  state.angle=angle;document.querySelectorAll('#angle-tabs button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.angle===angle)));renderChart();
}
$('angle-tabs').addEventListener('click',event=>{const button=event.target.closest('[data-angle]');if(button)selectAngle(button.dataset.angle);});
$('issues-list').addEventListener('click',event=>{
  const button=event.target.closest('[data-issue]');if(!button)return;
  const issue=state.report.issues.find(item=>item.type===button.dataset.issue);
  if(issue.angle_key)selectAngle(issue.angle_key);
  seek(issue.evidence_window?.start_time ?? state.report.release_time,true);
});
$('measurement-rows').addEventListener('click',event=>{
  const button=event.target.closest('[data-metric]');if(!button)return;
  const row=state.report.measurement_details.find(item=>item.key===button.dataset.metric);
  if(row.angle_key)selectAngle(row.angle_key);
  seek(row.window?.start_time ?? state.report.release_time,true);
});
window.addEventListener('resize',()=>state.chart?.resize());
function showResult(report,taskId) {
  state.report=report;state.task=taskId;state.angle=dimensionAngles[report.primary_issue?.type] || 'elbow';
  showPage('result-page');
try{renderLead(report);renderIssues(report);renderMethod(report);renderMetrics(report);}
catch(error){
  const box=document.createElement('p');
  box.className='error-message';
  box.style.margin='10px 0';
  const where=((error&&error.stack)||'').split(String.fromCharCode(10))[1]||'';
  box.textContent='报告渲染出错：'+(error&&error.message?error.message:error)+' @ '+where.trim();
  const page=document.getElementById('result-page');
  if(page)page.insertBefore(box,page.firstChild);
  console.error(error);
}layoutMetricsGrid();alignMetricsRows();keyframeFit();hideLegacyBlocks();wireTemplateSkeleton();buildTopVideoPair();initSyncPair();alignMetricsRowsV2();narrowLeadText();compactReportSpacing();pairMetricsWithScore();deleteNearRetention();layoutReportDashboard();$('method-details').open=false;
  setupVideos(report,taskId);
  if (typeof window.applyMultiSportReportUI === 'function') window.applyMultiSportReportUI(report);
  selectAngle(state.angle);
}
function dateTime(timestamp) {
  return new Date(timestamp*1000).toLocaleString('zh-CN',{month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
}
function rememberTask(task) {
  if(task.owned_by_current_user)return;
  const recent = {task_id:task.task_id,name:task.original_filename || state.file?.name || '投篮视频',
    created_at:task.created_at,expires_at:task.expires_at,delete_token:task.delete_token};
  try { localStorage.setItem(RECENT_KEY,JSON.stringify(recent)); } catch {}
  if(task.delete_token){ownedTasks.set(task.task_id,{token:task.delete_token,expires_at:task.expires_at});saveOwnedTasks();}
  state.recent=recent;
}
function saveOwnedTasks() {
  try {
    const stored=JSON.parse(localStorage.getItem(OWNED_KEY)||'{}');
    for(const [id,record] of Object.entries(stored))if(/^[a-f0-9]{32}$/.test(id)&&record.expires_at*1000>Date.now())ownedTasks.set(id,record);
    for(const [id,record] of ownedTasks)if(record.expires_at*1000<=Date.now())ownedTasks.delete(id);
    localStorage.setItem(OWNED_KEY,JSON.stringify(Object.fromEntries(ownedTasks)));
  } catch {}
}
function getDeleteToken(taskId) {
  if(!taskId)return null;
  saveOwnedTasks();
  return ownedTasks.get(taskId)?.token || (state.recent?.task_id===taskId?state.recent.delete_token:null);
}
function forgetDeleteToken(taskId) {
  ownedTasks.delete(taskId);
  try { const stored=JSON.parse(localStorage.getItem(OWNED_KEY)||'{}');delete stored[taskId];localStorage.setItem(OWNED_KEY,JSON.stringify(stored)); } catch {}
}
async function loadRecent() {
  if(state.user){$('recent-analysis').hidden=true;return loadAccountHistory();}
  $('account-history').hidden=true;
  try {
    const stored=JSON.parse(localStorage.getItem(RECENT_KEY) || 'null');
    if(!stored || !/^[a-f0-9]{32}$/.test(stored.task_id))return;
    state.recent=stored;
    const response=await fetch(`/api/result/${stored.task_id}`,{cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(response.status===404){localStorage.removeItem(RECENT_KEY);state.recent=null;$('recent-analysis').hidden=true;return;}
    if(!response.ok)return;
    const task=await response.json();state.recent=stored;
    text('recent-name',`本次投篮 · ${dateTime(task.created_at)}`);text('recent-original',`原始文件：${task.original_filename || stored.name || '未提供'}`);$('delete-recent').hidden=!getDeleteToken(stored.task_id);
    text('recent-meta',`${task.status==='done'?'报告已生成':task.status==='error'?'上次分析未完成':'仍在分析'}，保留至 ${dateTime(task.expires_at)}`);
    text('open-recent',task.status==='done'?'查看报告':'查看状态');
    $('recent-analysis').hidden=$('upload-page').hidden;
  } catch { /* Browser storage or a previous server may be unavailable. */ }
}
$('open-recent').addEventListener('click',()=>{
  if(!state.recent)return;if($('history-dialog').open)$('history-dialog').close();state.task=state.recent.task_id;beginLoading();
  history.replaceState(null,'',`#task=${state.task}`);poll(state.task,++state.generation);
});
async function loadAccountHistory() {
  if(!state.user)return;
  const username=state.user;
  
  try {
    const response=await fetch('/api/account/history',{cache:'no-store'});
    if(!response.ok)throw new Error();
    const data=await response.json();if(state.user!==username)return;
    if(!Array.isArray(data.records))throw new Error();
    state.historyRecords=data.records;renderAccountHistory();
  } catch { if(state.user===username)text('history-list','记录暂时无法加载，请稍后刷新。'); }
}
function renderAccountHistory() {
  const filter=$('history-filter').value || 'all';
  const records=state.historyRecords.filter(record=>filter==='all' || record.summary?.kind===filter);
  text('history-count',`显示 ${records.length} / ${state.historyRecords.length} 条`);
  $('history-list').innerHTML=records.length ? records.map(record=>`<div class="history-row"><span class="history-label"><strong>${escapeHtml(record.sport_label || '本次练习')}${record.action_label ? ' · ' + escapeHtml(record.action_label) : ''} · ${escapeHtml(dateTime(record.created_at))}</strong><br><span>${escapeHtml(record.summary?.title || '状态暂不可用')}</span>${record.summary?.detail?`<br><span class="small muted">${escapeHtml(record.summary.detail)}</span>`:''}${record.coach_note?.note?`<br><span class="small coach-note-inline">教练批注：${escapeHtml(record.coach_note.note)}</span>`:''}<br><span class="small muted">保留至 ${escapeHtml(dateTime(record.expires_at))}</span></span><button class="button subtle" data-open-task="${escapeHtml(record.task_id)}" type="button">${record.status==='done'?'查看报告':'查看状态'}</button>${record.status==='done'?`<button class="text-button" data-share-task="${escapeHtml(record.task_id)}" type="button">分享给班级</button>`:''}<button class="text-button" data-delete-task="${escapeHtml(record.task_id)}" type="button">删除</button></div>`).join('') : `<p class="small muted">${state.historyRecords.length?'没有符合筛选条件的记录。':'暂时没有未过期的记录。'}</p>`;
}
$('history-filter').addEventListener('change',renderAccountHistory);
$('history-list').addEventListener('click',event=>{
  const open=event.target.closest('[data-open-task]'),remove=event.target.closest('[data-delete-task]');
  if(open){if($('history-dialog').open)$('history-dialog').close();state.task=open.dataset.openTask;beginLoading();history.replaceState(null,'',`#task=${state.task}`);poll(state.task,++state.generation);}
  if(remove)openDelete(remove.dataset.deleteTask);
  const share=event.target.closest('[data-share-task]');if(share)openShare(share.dataset.shareTask);
});
async function loadAccount() {
  try {
    const response=await fetch('/api/account/me',{cache:'no-store'});
    if(!response.ok)throw new Error();
    const data=await response.json();
    state.user=data.username || null; state.role=data.role || 'student';
  }
  catch { state.user=null; state.role='student'; }
  text('account-name',state.user || '未登录');$('account-open').hidden=!!state.user;$('account-logout').hidden=!state.user;$('classes-open').hidden=!state.user;
  resetClassroom();
  $('classes-open').hidden=!state.user;$('history-open').hidden=!state.user;
  if ($('process-eval-open')) $('process-eval-open').hidden=!state.user;
  await loadRecent();
  if(state.user)await loadClasses();
  loadCoachAlerts();
}
function openAccountDialog() { $('account-error').hidden=true; if(!$('account-dialog').open)$('account-dialog').showModal(); }
$('account-open').addEventListener('click',openAccountDialog);
$('cover-enter').addEventListener('click',async()=>{
  if($('cover-enter').disabled)return;
  $('cover-enter').disabled=true;text('cover-status','正在进入…');
  const reduceMotion=typeof window.matchMedia==='function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(!reduceMotion)$('cover-page').classList.add('cover-entering');
  try {
    await Promise.all([accountReady,new Promise(resolve=>setTimeout(resolve,reduceMotion?0:420))]);
    if(state.user){ await returnToHome(); } else openAccountDialog();
  } finally { $('cover-page').classList.remove('cover-entering');$('cover-enter').disabled=false;text('cover-status',''); }

});
$('account-close').addEventListener('click',()=>{$('account-dialog').close();$('account-password').value='';});
$('account-form').addEventListener('submit',async event=>{
  event.preventDefault();const action=event.submitter?.value==='register'?'register':'login';
  $('account-error').hidden=true;$('account-login').disabled=true;$('account-register').disabled=true;
  try {
    const cleanUser=$('account-username').value.replace(/[\u200B-\u200D\uFEFF]/g,'').trim();
    const rawPass=$('account-password').value.replace(/[\u200B-\u200D\uFEFF]/g,'');
    $('account-username').value=cleanUser;
    const payload={username:cleanUser,password:rawPass};
    if(action==='register' && $('account-invite')) payload.invite_code=$('account-invite').value.trim();
    const response=await fetch(`/api/account/${action}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    const result=await response.json();
    if(!response.ok){
      let msg=typeof result.detail==='string'?result.detail:'请输入有效的账号和密码。';
      if(response.status===401 && /[！＠＃￥％……＆＊（）＿＋－＝]/.test(rawPass)) msg+='（检测到中文全角符号，请切换英文输入法重输）';
      throw new Error(msg);
    }
    $('account-password').value='';if($('account-invite'))$('account-invite').value='';$('account-dialog').close();state.user=null;await loadAccount();await returnToHome();
  } catch(error) {text('account-error',error.message || '连接失败，请稍后重试。');$('account-error').hidden=false;}
  finally {$('account-login').disabled=false;$('account-register').disabled=false;}
});
$('reset-submit')?.addEventListener('click',async()=>{
  $('reset-error').hidden=true;$('reset-status').textContent='';
  try {
    const response=await fetch('/api/account/reset-password',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({username:$('reset-username').value.trim(),code:$('reset-code').value.trim(),new_password:$('reset-password').value})});
    const result=await response.json();
    if(!response.ok)throw new Error(typeof result.detail==='string'?result.detail:'重置失败，请检查账号和口令。');
    text('reset-status','密码已重置，请用新密码登录。');
    $('account-username').value=$('reset-username').value.trim();
    ['reset-username','reset-code','reset-password'].forEach(id=>{ if($(id)) $(id).value=''; });
  } catch(error) { text('reset-error',error.message); $('reset-error').hidden=false; }
});
$('account-logout').addEventListener('click',async()=>{
  try {const response=await fetch('/api/account/logout',{method:'POST'});if(!response.ok)throw new Error();state.user=null;if($('history-dialog').open)$('history-dialog').close();resetClassroom();state.historyRecords=[];text('history-list','');text('history-count','');returnToUpload();await loadAccount();showPage('cover-page');}
  catch {text('status-message','退出失败，请重试。');$('status-message').hidden=false;}
});
$('standing-tips-open').addEventListener('click',()=>$('standing-tips-dialog').showModal());
$('standing-tips-close').addEventListener('click',()=>$('standing-tips-dialog').close());
$('password-close').addEventListener('click',()=>$('password-dialog').close());
$('password-dialog').addEventListener('close',()=>{
  ['password-current','password-new','password-repeat'].forEach(id=>{$(id).value='';});$('password-error').hidden=true;
});
$('password-form').addEventListener('submit',async event=>{
  event.preventDefault();$('password-error').hidden=true;
  if($('password-new').value!==$('password-repeat').value){text('password-error','两次输入的新密码不一致。');$('password-error').hidden=false;return;}
  $('password-save').disabled=true;
  try {
    const response=await fetch('/api/account/password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({current_password:$('password-current').value,new_password:$('password-new').value})});
    const result=await response.json();
    if(response.status===401){$('password-dialog').close();state.user=null;returnToUpload();await loadAccount();text('status-message','登录已过期，请重新登录。');$('status-message').hidden=false;return;}
    if(!response.ok)throw new Error(typeof result.detail==='string'?result.detail:'修改失败，请检查输入。');
    $('password-dialog').close();text('status-message','密码已更新，其他登录会话已退出。');$('status-message').hidden=false;setTimeout(()=>$('status-message').hidden=true,6000);
  } catch(error){text('password-error',error.message || '连接失败，请稍后重试。');$('password-error').hidden=false;}
  finally{$('password-save').disabled=false;}
});

function resetClassroom() {
  state.classGeneration++; state.reportGeneration++; state.classes=[]; state.selectedClass=null; state.shareTask=null;
  $('classes-open').hidden=true; if($('classes-dialog').open)$('classes-dialog').close(); $('class-list').innerHTML=''; $('class-detail').innerHTML='';
  text('class-message',''); $('class-code').value=''; $('class-name').value='';
  if($('share-dialog').open)$('share-dialog').close();
}
$('history-open').addEventListener('click',()=>{
  if(!state.user)return;
  $('recent-analysis').hidden=true;$('account-history').hidden=false;
  if(!$('history-dialog').open)$('history-dialog').showModal();
  state.historyLoading = false;
  Promise.resolve(loadAccountHistory()).finally(() => {
    if (!$('history-dialog').open) return;
    $('recent-analysis').hidden = true;
    $('account-history').hidden = false;
  });
  
});
$('history-close').addEventListener('click',()=>$('history-dialog').close());
$('classes-open').addEventListener('click',async()=>{if(!state.user)return; if(state.role==='coach'){await renderCoachHome();showPage('coach-page');return;} $('classes-dialog').showModal(); loadClasses();});
$('classes-close').addEventListener('click',()=>$('classes-dialog').close());
$('classes-dialog').addEventListener('close',()=>{state.selectedClass=null;state.reportGeneration++;$('class-detail').innerHTML='';});
async function classRequest(url, options={}) {
  const response=await fetch(url,{cache:'no-store',...options});
  const data=await response.json();
  if(!response.ok)throw new Error(typeof data.detail==='string'?data.detail:'操作失败，请重试。');
  return data;
}
async function loadClasses() {
  if(!state.user)return;
  const user=state.user, generation=state.classGeneration;
  try {
    const data=await classRequest('/api/classes');
    if(state.user!==user || state.classGeneration!==generation)return;
    state.classes=data.classes;
    if (typeof renderStudentHomeClasses === 'function') renderStudentHomeClasses();
    $('class-list').innerHTML=data.classes.length ? data.classes.map(c=>`<div class="class-row"><strong>${escapeHtml(c.name)}</strong> · ${c.role==='teacher'?'创建者 / 教师':'成员'} ${c.role==='teacher'?`<p class="small">邀请码：<strong>${escapeHtml(c.invite_code)}</strong>（请谨慎分享）</p>`:''}<button class="text-button" type="button" data-class-open="${escapeHtml(c.id)}">查看班级</button>${c.role==='member'?`<button class="text-button" type="button" data-class-leave="${escapeHtml(c.id)}">退出班级</button>`:''}</div>`).join('') : '<p class="small muted">还没有班级。</p>';
  } catch(error){if(state.user===user && state.classGeneration===generation)text('class-message',error.message);}
}
async function changeClass(url, body) {
  const user=state.user, generation=state.classGeneration;
  try {await classRequest(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(state.user!==user || generation!==state.classGeneration)return; $('class-name').value='';$('class-code').value='';text('class-message','操作成功。');await loadClasses();}
  catch(error){if(state.user===user && generation===state.classGeneration)text('class-message',error.message);}
}
$('class-create').addEventListener('click',()=>changeClass('/api/classes',{name:$('class-name').value}));
$('class-join').addEventListener('click',()=>changeClass('/api/classes/join',{invite_code:$('class-code').value}));
async function showClass(id) {
  const c=state.classes.find(item=>item.id===id); if(!c)return;
  state.selectedClass=id; state.reportGeneration++; const user=state.user, generation=state.classGeneration;
  $('class-detail').innerHTML='<p class="small muted">正在加载…</p>';
  try {
    const data=await classRequest(`/api/classes/${encodeURIComponent(id)}/${c.role==='teacher'?'dashboard':'my-shares'}`);
    if(state.user!==user || generation!==state.classGeneration || state.selectedClass!==id)return;
    const shares=data.shares || [];
    $('class-detail').innerHTML=`<h3>${escapeHtml(c.name)}</h3>${c.role==='teacher'?studentSummary(data):''}${c.role==='teacher'?`<p class="small muted">成员：${data.members.length?data.members.map(m=>escapeHtml(m.username)).join('、'):'暂无'}</p>`:''}${shares.length?shares.map(item=>`<div class="class-row"><strong>${c.role==='teacher'?escapeHtml(item.username)+' · ':''}本次投篮 · ${escapeHtml(dateTime(item.created_at))}</strong><p class="small muted">保留至 ${escapeHtml(dateTime(item.expires_at))}</p>${item.note?`<p>教练备注：${escapeHtml(item.note)}</p>`:''}${c.role==='teacher'?`<button class="text-button" data-class-report="${escapeHtml(item.task_id)}" type="button">查看报告</button>`:`<button class="text-button" data-unshare="${escapeHtml(item.task_id)}" type="button">撤回分享</button>`}</div>`).join(''):'<p class="small muted">暂无分享的报告。</p>'}<div id="class-report"></div>`;
    if(c.role!=='teacher') renderStudentWork(id);
  } catch(error){if(state.user===user && generation===state.classGeneration && state.selectedClass===id)text('class-detail',error.message);}
}
$('class-list').addEventListener('click',async event=>{
  const open=event.target.closest('[data-class-open]'), leave=event.target.closest('[data-class-leave]');
  if(open)showClass(open.dataset.classOpen);
  if(leave && window.confirm('退出后将撤回该班所有分享并删除相关教练备注。确定退出？')){
    const user=state.user,generation=state.classGeneration;
    try{await classRequest(`/api/classes/${encodeURIComponent(leave.dataset.classLeave)}/membership`,{method:'DELETE'});if(user!==state.user || generation!==state.classGeneration)return;state.selectedClass=null;$('class-detail').innerHTML='';await loadClasses();}
    catch(error){if(user===state.user && generation===state.classGeneration)text('class-message',error.message);}
  }
});
$('class-detail').addEventListener('click',async event=>{
  const c=state.selectedClass,user=state.user,generation=state.classGeneration;
  const unshare=event.target.closest('[data-unshare]'), report=event.target.closest('[data-class-report]'), save=event.target.closest('[data-save-note]');
  if(!c || !user)return;
  try {
    if(unshare){if(!window.confirm('撤回后教师将无法继续查看，备注也会删除。确定撤回？'))return;await classRequest(`/api/classes/${encodeURIComponent(c)}/shares/${encodeURIComponent(unshare.dataset.unshare)}`,{method:'DELETE'});if(user===state.user && generation===state.classGeneration && c===state.selectedClass)await showClass(c);}
    if(report){const reportGeneration=++state.reportGeneration, task=report.dataset.classReport, base=`/api/classes/${encodeURIComponent(c)}/reports/${encodeURIComponent(task)}`, data=await classRequest(base);if(user!==state.user || generation!==state.classGeneration || c!==state.selectedClass || reportGeneration!==state.reportGeneration)return;const view=data.report, issue=view.primary_issue; $('class-report').innerHTML=`<h3>报告复核</h3><p>${escapeHtml(issue?.title || (view.assessment_status==='retake_recommended'?'暂不能判断动作，请检查选段与拍摄条件':'暂无可用提示'))}</p><p>${escapeHtml(issue?.detail || '')}</p><p>${escapeHtml(issue?.suggestion || '')}</p><p class="small muted">${escapeHtml(view.limitations?.measurement)} ${escapeHtml(view.limitations?.release)}</p>${view.keyframe_image?`<img src="${base}/media/frame" alt="候选关键帧">`:''}${view.annotated_video?`<video controls playsinline src="${base}/media/video" aria-label="标注视频"></video>`:''}<label>教练备注<textarea id="class-note" maxlength="500">${escapeHtml(data.note)}</textarea></label><button data-save-note="${escapeHtml(task)}" class="button dark" type="button">保存备注</button><p id="class-note-status" role="status"></p>`;}
    if(save){await classRequest(`/api/classes/${encodeURIComponent(c)}/reports/${encodeURIComponent(save.dataset.saveNote)}/note`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({note:$('class-note').value})});if(user===state.user && generation===state.classGeneration && c===state.selectedClass)text('class-note-status','备注已保存。');}
  } catch(error){if(user===state.user && generation===state.classGeneration && c===state.selectedClass)text('class-message',error.message);}
});
function openShare(task) {
  state.shareTask=task;const joined=state.classes.filter(c=>c.role==='member');
  $('share-class').innerHTML=joined.map(c=>`<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('');
  $('share-confirm').disabled=!joined.length;text('share-message',joined.length?'':'请先使用邀请码加入班级。');$('share-dialog').showModal();
}
$('share-cancel').addEventListener('click',()=>$('share-dialog').close());
$('share-confirm').addEventListener('click',async()=>{
  const user=state.user,generation=state.classGeneration,task=state.shareTask, id=$('share-class').value;
  try {await classRequest(`/api/classes/${encodeURIComponent(id)}/shares/${encodeURIComponent(task)}`,{method:'POST'});if(user!==state.user || generation!==state.classGeneration)return;$('share-dialog').close();text('class-message','已分享，可在班级中撤回。');}
  catch(error){if(user===state.user && generation===state.classGeneration)text('share-message',error.message);}
});

async function loadPrivacy() {
  $('privacy-retry').hidden=true;
  try {
    const response=await fetch('/api/privacy',{cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw new Error('Policy unavailable');
    const policy=await response.json();
    if(!numeric(policy.retention_seconds) || !policy.manual_deletion || policy.training_use!==false || policy.preflight?.sample_count!==3 || policy.preflight?.stored!==false)throw new Error('Unexpected privacy policy');
    state.privacy=policy;const hours=policy.retention_seconds/3600,minutes=policy.cleanup_interval_seconds/60;
    text('privacy-summary',`视频和报告默认保留 ${hours} 小时，可随时删除，不用于模型训练。`);
    $('privacy-details').innerHTML=`<p>选择视频后，浏览器将 3 张低清预览图发送至此服务，检查人数与入镜情况。预览图仅供本次检查，不保存为图片文件，不加入分析记录，也不用于模型训练。完整视频在你确认分析后才上传。</p><p>视频用于生成本次分析，本项目不将上传内容用于模型训练。</p><p>新上传的视频、标注视频、关键帧和报告默认保留 ${number(hours,0)} 小时。到期立即停止访问；服务运行时每 ${number(minutes,0)} 分钟清理，停机期间在下次启动后清理。正在分析的任务被删除后会先停止访问，工作结束后清理文件。</p><p>登录后上传的记录与本机账号绑定，登录同一账号可查看或删除。匿名上传的记录可凭地址查看，提前删除需使用上传时的浏览器。旧记录不会自动转入账号。</p><p>账号数据存在此电脑；不支持密码找回。删除视频不包括设备上的原件、下载副本或外部备份。</p>`;
    updateAnalyzeEnabled();if(state.checkStatus==='waiting')checkSelectedVideo();
  } catch {
    state.privacy=null;updateAnalyzeEnabled();text('privacy-summary','暂时无法确认保存策略，请重试后再上传。');
    $('privacy-retry').hidden=false;
  }
}
$('privacy-retry').addEventListener('click',loadPrivacy);
document.querySelectorAll('.privacy-trigger').forEach(button=>button.addEventListener('click',()=>$('privacy-dialog').showModal()));
$('privacy-close').addEventListener('click',()=>$('privacy-dialog').close());
function openDelete(taskId) { if(!taskId)return;state.deletingTask=taskId;$('delete-error').hidden=true;$('delete-dialog').showModal(); }
$('delete-current').addEventListener('click',()=>openDelete(state.task));
$('delete-recent').addEventListener('click',()=>openDelete(state.recent?.task_id));
$('delete-cancel').addEventListener('click',()=>$('delete-dialog').close());
$('delete-confirm').addEventListener('click',async()=>{
  const taskId=state.deletingTask;if(!taskId)return;$('delete-confirm').disabled=true;
  try {
    const token=getDeleteToken(taskId);
    const response=await fetch(`/api/tasks/${encodeURIComponent(taskId)}`,{method:'DELETE',headers:token?{'X-Delete-Token':token}:{}});
    const result=await response.json();if(!response.ok)throw new Error(result.detail || '删除失败，请重试');
    forgetDeleteToken(taskId);
    if(state.recent?.task_id===taskId){try{localStorage.removeItem(RECENT_KEY);}catch{}state.recent=null;}
    $('delete-dialog').close();returnToUpload();
    text('status-message',result.status==='deletion_pending'?'已停止访问，分析结束后将完成文件清理。':'本次视频、关键帧和报告已删除。');
    $('status-message').hidden=false;setTimeout(()=>$('status-message').hidden=true,6000);
  } catch(error){text('delete-error',error.message);$('delete-error').hidden=false;}
  finally{$('delete-confirm').disabled=false;}
});
let accountReady=Promise.resolve();
if(typeof window.fetch==='function'){loadPrivacy();accountReady=loadAccount();}
// 试用部署要求邀请码时，注册表单才显示该输入框。
if(typeof window.fetch==='function'){
  fetch('/api/capabilities',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(data=>{
    const field=$('account-invite-field');
    if(field && data?.account?.invite_required) field.hidden=false;
  }).catch(()=>{});
}
const restoredTask=location.hash.match(/^#task=([a-f0-9]{8}|[a-f0-9]{32})$/)?.[1];
if(restoredTask){state.task=restoredTask;beginLoading();poll(restoredTask,++state.generation);}

// 教练看板：按学生聚合「交了几次 / 最近一次 / 多少条还没批注」。
function studentSummary(data) {
  const rows = Array.isArray(data.students) ? data.students : [];
  if (!rows.length) return '';
  const pending = data.pending_notes_total || 0;
  return `<div class="student-summary"><p class="small muted">${pending ? `还有 ${pending} 条分享没批注` : '所有分享都批过了'}</p>`
    + rows.map(student => `<div class="student-row"><strong>${escapeHtml(student.username)}</strong>`
        + `<span class="small muted">已传 ${student.task_count} 次${student.last_task_at ? ` · 最近 ${escapeHtml(dateTime(student.last_task_at))}` : ' · 还没上传'}</span>`
        + `${student.pending_notes ? `<span class="student-badge">待批注 ${student.pending_notes}</span>` : ''}`
        + `${student.latest_shared_task ? `<button class="text-button" data-class-report="${escapeHtml(student.latest_shared_task)}" type="button">看最近一次</button>` : ''}`
        + '</div>').join('')
    + '</div>';
}

// 教练批注提醒：学生进入上传页时检查有没有没看过的批注。
async function loadCoachAlerts() {
  const box = $('coach-alerts'); if (!box) return;
  if (!state.user || state.role !== 'student') { box.hidden = true; box.innerHTML = ''; return; }
  try {
    const response = await fetch('/api/account/notifications', {cache: 'no-store'});
    if (!response.ok) { box.hidden = true; return; }
    const data = await response.json();
    if (!data.unread) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = '<p class="coach-alerts-title">教练给你留了 ' + data.unread + ' 条批注</p>'
      + data.notes.map(item => '<p class="coach-alerts-item"><strong>' + escapeHtml(item.class_name) + '</strong>：' + escapeHtml(item.note) + '</p>').join('');
  } catch { box.hidden = true; }
}
async function markCoachNoteSeen(taskId) {
  if (!taskId || markCoachNoteSeen.done === taskId) return;  // 每个任务只上报一次，避免 404 反复重试
  markCoachNoteSeen.done = taskId;
  try { await fetch('/api/account/notifications/' + encodeURIComponent(taskId) + '/seen', {method: 'POST'}); } catch {}
}
// 阶段与角速度：数据全部来自逐帧角度差分，没有额外模型。
function renderMetrics(report) {
  const strip = $('phase-strip'), rows = $('velocity-rows'), note = $('velocity-limitation');
  if (!strip || !rows) return;
  const phases = report.phases || [], vel = report.angular_velocities || null;
  // 投篮进度条：按真实时长分段的横向条，播放时高亮当前阶段。
  const total = phases.reduce((sum, phase) => sum + Math.max(phase.end_time - phase.start_time, 0.001), 0) || 1;
  const merged = phases.length >= 4
    ? [
        { label: '准备', start_time: phases[0].start_time, end_time: phases[1].end_time },
        { label: '出手', start_time: phases[2].start_time, end_time: phases[phases.length - 1].end_time },
      ]
    : phases.map(phase => ({ label: phase.label, start_time: phase.start_time, end_time: phase.end_time }));
  strip.innerHTML = '<div class="phase-bar">' + merged.map(phase => {
    const span = Math.max((phase.end_time - phase.start_time) * 2, 1);
    return '<div class="phase-seg" data-start="' + phase.start_time + '" data-end="' + phase.end_time + '" style="flex:' + span + '">'
      + '<strong>' + escapeHtml(phase.label) + '</strong>'
      + '<em>' + escapeHtml(seconds(phase.start_time)) + '–' + escapeHtml(seconds(phase.end_time)) + '</em></div>';
  }).join('') + '</div>';
  Array.from(strip.querySelectorAll('.phase-seg')).forEach(seg => {
    seg.style.setProperty('display', 'flex', 'important');
    seg.style.setProperty('flex-direction', 'column', 'important');
    seg.style.setProperty('justify-content', 'center', 'important');
    seg.style.setProperty('align-items', 'flex-start', 'important');
    seg.style.setProperty('padding-left', '12px', 'important');
  });
  const labels = {elbow: '肘关节', knee: '膝关节', shoulder: '肩关节', hip: '髋关节'};
  const order = Object.entries((vel && vel.joints) || {})
    .map(([key, item]) => ({ label: labels[key] || key, time: item.peak_time }))
    .sort((a, b) => a.time - b.time);
  const orderBox = $('velocity-order');
  if (orderBox) {
    orderBox.innerHTML = order.length >= 2
      ? '<strong>发力顺序</strong> ' + order.map(item => item.label + ' ' + seconds(item.time)).join(' → ')
      : '';
  }
  rows.innerHTML = Object.entries((vel && vel.joints) || {}).map(([key, item]) =>
      '<div class="velocity-row"><strong>' + (labels[key] || key) + '</strong>'
      + '<span>稳健值 ' + item.p90 + '°/s</span>'
      + '<span class="small muted">峰值 ' + item.peak + '°/s · 出现在 ' + seconds(item.peak_time) + '</span></div>').join('');
  const ball = report.ball;
  if (note) {
    note.textContent = (vel && vel.limitations) || '';
    if (ball && ball.hit_ratio != null) {
      const diff = (report.release_time != null && ball.release_time_by_ball != null)
        ? Math.abs(report.release_time - ball.release_time_by_ball).toFixed(2) : null;
      note.textContent += ' 球检测命中 ' + Math.round(ball.hit_ratio * 100) + '%'
        + (ball.release_time_by_ball == null ? '' : '，球离手约 ' + ball.release_time_by_ball + ' 秒')
        + (diff ? '（与姿态估计差 ' + diff + ' 秒）' : '')
        + (ball.reliability === 'low' ? ' —— 命中率偏低，仅供参考' : '') + '。';
    }
  }
}
// ===== 教练班级页：创建成功直接进入，邀请码与学生进度同屏 =====
async function openClassPage(classId) {
  state.classPageId = classId;
  const title = $('class-title'), code = $('class-code'), students = $('class-students'), shares = $('class-shares');
  if (!title) return;
  showPage('class-page');
  title.textContent = '加载中…'; code.textContent = ''; students.innerHTML = ''; shares.innerHTML = '';
  try {
    const response = await fetch('/api/classes/' + encodeURIComponent(classId) + '/dashboard', {cache:'no-store'});
    if (!response.ok) throw new Error('班级加载失败');
    const data = await response.json();
    const info = (await (await fetch('/api/classes', {cache:'no-store'})).json()).classes.find(item => item.id === classId) || {};
    title.textContent = info.name || '班级';
    code.textContent = info.invite_code || '';
    students.innerHTML = (data.students || []).length
      ? (data.pending_notes_total ? '<p class="small muted">还有 ' + data.pending_notes_total + ' 条分享没批注</p>' : '<p class="small muted">所有分享都批过了</p>')
        + data.students.map(item => '<div class="student-row"><strong>' + escapeHtml(item.username) + '</strong>'
            + '<span class="small muted">已传 ' + item.task_count + ' 次' + (item.last_task_at ? ' · 最近 ' + escapeHtml(dateTime(item.last_task_at)) : ' · 还没上传') + '</span>'
            + (item.pending_notes ? '<span class="student-badge">待批注 ' + item.pending_notes + '</span>' : '')
            + (item.latest_shared_task ? '<button class="text-button" data-class-note="' + escapeHtml(item.latest_shared_task) + '" type="button">看最近一次</button>' : '')
            + '</div>').join('')
      : '<p class="empty-note">还没有学生加入。把上面的邀请码发给学生，他们在「加入班级」里填。</p>';
    shares.innerHTML = (data.shares || []).length
      ? data.shares.map(item => '<div class="class-row"><strong>' + escapeHtml(item.username) + ' · ' + escapeHtml(dateTime(item.created_at)) + '</strong>'
          + '<p class="small muted">' + (item.note ? '已批注：' + escapeHtml(item.note) : '还没有批注') + '</p>'
          + '<button class="text-button" data-class-note="' + escapeHtml(item.task_id) + '" type="button">查看并批注</button></div>').join('')
      : '<p class="empty-note">还没有人分享报告。</p>';
    await renderCoachWork(classId);
    await renderWorkMatrix(classId);
    if (typeof window.renderClassProcessEval === 'function') await window.renderClassProcessEval(classId);
  } catch (error) {
    title.textContent = '班级加载失败';
    students.innerHTML = '<p class="empty-note">' + escapeHtml(error.message) + '</p>';
  }
}
async function openClassNoteDialog(taskId) {
  const dialog = $('class-note-dialog'); if (!dialog) return;
  const classId = state.classPageId;
  $('class-note-report').innerHTML = '<p class="small muted">正在加载报告…</p>';
  $('class-note-text').value = ''; $('class-note-error').hidden = true;
  dialog.dataset.task = taskId;
  dialog.showModal();
  try {
    const response = await fetch('/api/classes/' + encodeURIComponent(classId) + '/reports/' + encodeURIComponent(taskId), {cache:'no-store'});
    if (!response.ok) throw new Error('报告暂时打不开');
    const data = await response.json();
    const view = data.report || {};
    const issue = view.primary_issue;
    $('class-note-report').innerHTML = '<p><strong>' + escapeHtml(issue ? issue.title : '没有触发规则偏差') + '</strong></p>'
      + '<p class="small muted">' + escapeHtml(issue ? (issue.detail || '') : '这次没有可展示的规则提示。') + '</p>'
      + (view.keyframe_image ? '<img class="note-keyframe" src="/api/classes/' + encodeURIComponent(classId) + '/reports/' + encodeURIComponent(taskId) + '/media/frame" alt="候选关键帧">' : '');
    $('class-note-text').value = data.note || '';
  } catch (error) {
    $('class-note-report').innerHTML = '<p class="empty-note">' + escapeHtml(error.message) + '</p>';
  }
}
$('class-note-save')?.addEventListener('click', async () => {
  const dialog = $('class-note-dialog');
  const classId = state.classPageId, taskId = dialog.dataset.task;
  try {
    const response = await fetch('/api/classes/' + encodeURIComponent(classId) + '/reports/' + encodeURIComponent(taskId) + '/note',
      {method:'PUT', headers:{'Content-Type':'application/json'}, body: JSON.stringify({note: $('class-note-text').value})});
    if (!response.ok) throw new Error('保存失败，请重试');
    dialog.close();
    await openClassPage(classId);
  } catch (error) { $('class-note-error').textContent = error.message; $('class-note-error').hidden = false; }
});
$('class-shares')?.addEventListener('click', event => {
  const button = event.target.closest('[data-class-note]');
  if (button) openClassNoteDialog(button.dataset.classNote);
});
$('class-students')?.addEventListener('click', event => {
  const button = event.target.closest('[data-class-note]');
  if (button) openClassNoteDialog(button.dataset.classNote);
});
$('class-back')?.addEventListener('click', async () => { await renderCoachHome(); showPage('coach-page'); });
$('class-copy')?.addEventListener('click', async () => {
  const text = $('class-code').textContent || '';
  try { await navigator.clipboard.writeText(text); $('class-copy').textContent = '已复制'; setTimeout(() => { $('class-copy').textContent = '复制'; }, 1500); }
  catch { text('class-copy', '请手动选中复制'); }
});
$('coach-new-class')?.addEventListener('click', () => { if ($('new-class-dialog') && !$('new-class-dialog').open) $('new-class-dialog').showModal(); });
$('new-class-cancel')?.addEventListener('click', () => $('new-class-dialog').close());
$('new-class-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const name = $('new-class-name').value.trim();
  if (!name) return;
  $('new-class-create').disabled = true;
  try {
    const response = await fetch('/api/classes', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({
      name,
      sport: $('new-class-sport') ? $('new-class-sport').value : 'basketball',
      course_type: $('new-class-type') ? $('new-class-type').value : 'public_pe',
    })});
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : '创建失败');
    $('new-class-dialog').close(); $('new-class-name').value = '';
    await renderCoachHome(); showPage('coach-page');
  } catch (error) { $('new-class-error').textContent = error.message || '创建失败'; $('new-class-error').hidden = false; }
  finally { $('new-class-create').disabled = false; }
});
// ===== 动作模板对比页：与"我的报告"分开，避免两段视频挤在同一屏 =====
$('open-compare')?.addEventListener('click', () => {
  if (!state.report) return;
  showPage('compare-page');
});
$('compare-back')?.addEventListener('click', () => showPage('result-page'));
$('compare-play')?.addEventListener('click', () => {
  const video = $('standard-video'); if (!video) return;
  if (video.paused) video.play().catch(() => {}); else video.pause();
});
$('compare-restart')?.addEventListener('click', () => {
  const video = $('standard-video'); if (!video) return;
  video.pause();
  const anchor = state.report?.reference?.release_time;
  video.currentTime = Number.isFinite(anchor) ? anchor : 0;
});
// ===== 教练台（新版）：侧栏说明 + 三个页签 + 班级数据/问题分布/学生档案 =====
async function renderCoachHome() {
  const list = $('coach-classes'); if (!list) return;
  try {
    const response = await fetch('/api/classes', {cache:'no-store'});
    if (!response.ok) throw new Error();
    const allClasses = (await response.json()).classes.filter(item => item.role === 'teacher');
    const termSelect = $('coach-term');
    const selectedTerm = termSelect?.value || '';
    if (termSelect) {
      const terms = [...new Set(allClasses.map(item => item.term).filter(Boolean))].sort().reverse();
      termSelect.innerHTML = '<option value="">全部学期</option>' + terms.map(term => '<option value="' + escapeHtml(term) + '">' + escapeHtml(term) + '</option>').join('');
      termSelect.value = terms.includes(selectedTerm) ? selectedTerm : '';
    }
    const classes = selectedTerm ? allClasses.filter(item => item.term === selectedTerm) : allClasses;
    state.coachClasses = classes;
    if (!state.coachClassId || !classes.some(item => item.id === state.coachClassId)) {
      state.coachClassId = classes.length ? classes[0].id : null;
    }
    text('coach-greeting', classes.length ? '我的班级' : '还没有班级');
    text('coach-class-count', classes.length ? classes.length + ' 个' : '');
    text('coach-account', state.user || '');
    list.innerHTML = classes.length
      ? classes.map(item => '<div class="coach-class-row"><div><strong>' + escapeHtml(item.name) + '</strong><br><span class="small muted">邀请码 <code>' + escapeHtml(item.invite_code) + '</code></span></div><button class="button subtle" data-coach-open="' + escapeHtml(item.id) + '" type="button">进入班级</button></div>').join('')
      : '<p class="empty-note">点右上「新建班级」创建第一个班，然后把邀请码发给学生。</p>';
    const options = classes.map(item => '<option value="' + escapeHtml(item.id) + '"' + (item.id === state.coachClassId ? ' selected' : '') + '>' + escapeHtml(item.name) + '</option>').join('');
    if ($('coach-class-select')) $('coach-class-select').innerHTML = options || '<option value="">暂无班级</option>';
    if ($('coach-class-select-2')) $('coach-class-select-2').innerHTML = options || '<option value="">暂无班级</option>';
    await renderCoachStats();
  } catch {
    list.innerHTML = '<p class="empty-note">班级暂时加载不出来，请刷新重试。</p>';
  }
}
async function renderCoachStats() {
  const classId = state.coachClassId;
  const overview = $('coach-overview'), dataOverview = $('coach-data-overview');
  const bars = $('coach-issue-bars'), students = $('coach-students');
  if (!classId) {
    if (overview) overview.innerHTML = '<p class="empty-note">先建一个班级。</p>';
    if (dataOverview) dataOverview.innerHTML = '';
    if (bars) bars.innerHTML = '';
    if (students) students.innerHTML = '';
    return;
  }
  try {
    const [statsResponse, dashboardResponse] = await Promise.all([
      fetch('/api/classes/' + encodeURIComponent(classId) + '/stats', {cache:'no-store'}),
      fetch('/api/classes/' + encodeURIComponent(classId) + '/dashboard', {cache:'no-store'})
    ]);
    if (!statsResponse.ok) throw new Error('数据加载失败');
    const stats = await statsResponse.json();
    const dashboard = dashboardResponse.ok ? await dashboardResponse.json() : {students: []};
    const averageText = stats.average_score == null ? '样本不足' : stats.average_score + ' 分';
    const summaryHtml = '<div class="stat-tiles"><div class="stat-tile"><span>全班平均分</span><strong>' + escapeHtml(String(averageText)) + '</strong><em class="small muted">' + stats.scored_reports + ' 份可评分</em></div>'
      + '<div class="stat-tile"><span>分享报告</span><strong>' + stats.reports + '</strong><em class="small muted">成员 ' + stats.members + ' 人</em></div></div>';
    const barsHtml = (stats.issue_distribution || []).length
      ? '<h3 class="coach-subtitle">问题分布</h3>' + stats.issue_distribution.map(item =>
          '<div class="issue-bar"><span class="issue-bar-label">' + escapeHtml(item.label) + '</span>'
          + '<span class="issue-bar-track"><span class="issue-bar-fill" style="width:' + Math.round(item.ratio * 100) + '%"></span></span>'
          + '<span class="small muted">' + item.count + ' 次</span></div>').join('')
      : '<p class="empty-note">还没有分享的报告，暂时没有分布数据。</p>';
    if (overview) overview.innerHTML = summaryHtml + barsHtml;
    if (dataOverview) dataOverview.innerHTML = summaryHtml;
    if (bars) bars.innerHTML = barsHtml;
    if (students) {
      const rows = (dashboard.students || []);
      students.innerHTML = rows.length ? rows.map(item =>
        '<div class="student-row"><button class="text-button student-name" data-member="' + escapeHtml(item.username) + '" type="button">' + escapeHtml(item.username) + '</button>'
        + '<span class="small muted">已传 ' + item.task_count + ' 次' + (item.last_task_at ? ' · 最近 ' + escapeHtml(dateTime(item.last_task_at)) : ' · 还没上传') + '</span>'
        + (item.pending_notes ? '<span class="student-badge">待批注 ' + item.pending_notes + '</span>' : '')
        + '</div>').join('') : '<p class="empty-note">还没有学生加入。</p>';
    }
  } catch (error) {
    if (overview) overview.innerHTML = '<p class="empty-note">' + escapeHtml(error.message || '数据加载失败') + '</p>';
  }
}
async function openMemberPage(username) {
  const name = $('member-name'), list = $('member-reports');
  if (!name || !list) return;
  name.textContent = username;
  list.innerHTML = '<p class="small muted">正在加载…</p>';
  showPage('member-page');
  try {
    const response = await fetch('/api/classes/' + encodeURIComponent(state.coachClassId) + '/students/' + encodeURIComponent(username), {cache:'no-store'});
    if (!response.ok) throw new Error('档案加载失败');
    const data = await response.json();
    list.innerHTML = (data.reports || []).length ? data.reports.map(item =>
      '<div class="class-row"><strong>' + escapeHtml(dateTime(item.created_at)) + '</strong>'
      + '<span class="small muted">' + (item.score == null ? '样本不足' : item.score + ' 分') + (item.issue ? ' · 优先复核：' + escapeHtml(item.issue) : ' · 未触发规则') + '</span>'
      + (item.note ? '<p class="small">已批注：' + escapeHtml(item.note) + '</p>' : '<p class="small muted">还没有批注</p>')
      + '<button class="text-button" data-class-note="' + escapeHtml(item.task_id) + '" type="button">查看并批注</button></div>').join('')
      : '<p class="empty-note">这个学生还没有分享报告到本班。</p>';
  } catch (error) {
    list.innerHTML = '<p class="empty-note">' + escapeHtml(error.message) + '</p>';
  }
}
document.querySelectorAll('.coach-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.coach-tab').forEach(item => item.classList.toggle('is-active', item === tab));
    document.querySelectorAll('.coach-panel').forEach(panel => { panel.hidden = panel.dataset.panel !== tab.dataset.tab; });
  });
});
['coach-class-select', 'coach-class-select-2'].forEach(id => {
  const select = $(id);
  if (select) select.addEventListener('change', event => { state.coachClassId = event.target.value; renderCoachStats(); });
});
$('coach-students')?.addEventListener('click', event => {
  const button = event.target.closest('[data-member]');
  if (button) openMemberPage(button.dataset.member);
});
$('member-back')?.addEventListener('click', async () => { await renderCoachStats(); showPage('coach-page'); });
document.querySelectorAll('[data-help]').forEach(button => {
  button.addEventListener('click', () => {
    const kind = button.dataset.help;
    text('help-title', kind === 'faq' ? '常见问题' : '使用须知');
    $('help-body').innerHTML = kind === 'faq'
      ? '<p>学生看不到班级数据？—— 他们需要先用班级邀请码加入，再在「我的记录」里点分享。</p><p>教练批注学生能看到吗？—— 能，学生打开那份报告时首屏会显示，首页也会提示未读条数。</p><p>为什么有的报告没有分数？—— 检测质量不足时不发布总分，只给重拍建议。</p>'
      : '<p>拍摄：全身入镜、单人、光线充足，每段 5–12 秒。正面、侧面、背面都能分析；侧面机位测出的角度最接近真实。</p><p>流程：学生上传 → 查看报告 → 分享到班级 → 教练逐条看并写批注。</p><p>数据：视频与报告保留 24 小时，到期自动删除；账号与班级数据长期保留。</p>';
    if (!$('help-dialog').open) $('help-dialog').showModal();
  });
});
$('help-close')?.addEventListener('click', () => $('help-dialog').close());
$('coach-logout')?.addEventListener('click', async () => {
  try { await fetch('/api/account/logout', {method:'POST'}); } catch {}
  state.user = null; state.role = 'student'; state.coachClasses = []; state.coachClassId = null;
  showPage('cover-page'); await loadAccount();
});
// 密码框切换：🙈 隐藏中，🐵 明文可见，只切换显示方式，不改输入框的值。
if (typeof document.addEventListener === 'function') document.addEventListener('click', event => {
  const button = event.target.closest('.pw-toggle');
  if (!button) return;
  const input = document.getElementById(button.dataset.pw);
  if (!input) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  button.textContent = show ? '🐵' : '🙈';
  button.setAttribute('aria-pressed', show ? 'true' : 'false');
  button.setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
  button.setAttribute('title', show ? '隐藏密码' : '显示密码');
});
// 视频播放时高亮当前投篮阶段
if (typeof document !== 'undefined' && document.getElementById) {
  const resultVideo = document.getElementById('result-video');
  if (resultVideo) {
    resultVideo.addEventListener('timeupdate', () => {
      const bar = document.querySelector('.phase-bar'); if (!bar) return;
      const now = resultVideo.currentTime;
      bar.querySelectorAll('.phase-seg').forEach(seg => {
        if (document.getElementById('sync-skeleton')) return;  // 由右上小框驱动
        const start = Number(seg.dataset.start), end = Number(seg.dataset.end);
        const isLast = seg === segs[segs.length - 1];
        seg.classList.toggle('is-current', now >= start && (isLast ? now <= end : now < end));
      });
    });
  }
}
// ===== 作业与考试 =====
async function renderCoachWork(classId) {
  const box = $('class-work'); if (!box) return;
  box.innerHTML = '<p class="small muted">正在加载…</p>';
  try {
    const response = await fetch('/api/classes/' + encodeURIComponent(classId) + '/exams', {cache:'no-store'});
    if (!response.ok) throw new Error('加载失败');
    const data = await response.json();
    box.innerHTML = (data.exams || []).length ? data.exams.map(item =>
      '<div class="work-row"><div><strong>' + escapeHtml(item.title) + '</strong>'
      + '<span class="work-kind ' + (item.kind === 'homework' ? 'is-homework' : 'is-exam') + '">' + (item.kind === 'homework' ? '作业' : '考试') + '</span>'
      + (item.due_at ? '<span class="small muted">截止 ' + escapeHtml(dateTime(item.due_at)) + '</span>' : '') + '</div>'
      + '<span class="small muted">已交 ' + item.submissions + '</span>'
      + '<button class="button subtle" data-work-results="' + escapeHtml(item.id) + '" type="button">看成绩 / 批改</button>'
      + '<button class="text-button" data-work-edit="' + escapeHtml(item.id) + '" type="button">编辑</button>'
      + '<button class="text-button" data-work-del="' + escapeHtml(item.id) + '" type="button">删除</button></div>').join('')
      : '<p class="empty-note">还没有布置作业或考试。点上面按钮布置一个。</p>';
  } catch (error) { box.innerHTML = '<p class="empty-note">' + escapeHtml(error.message) + '</p>'; }
}
async function openWorkResults(examId) {
  const box = $('class-work-results'), classId = state.classPageId;
  if (!box) return;
  box.innerHTML = '<p class="small muted">正在加载成绩…</p>';
  try {
    const response = await fetch('/api/classes/' + encodeURIComponent(classId) + '/exams/' + encodeURIComponent(examId), {cache:'no-store'});
    if (!response.ok) throw new Error('成绩加载失败');
    const data = await response.json();
    const exam = data.exam || {};
    box.innerHTML = '<div class="work-results"><h3>' + escapeHtml(exam.title || '') + ' · 成绩表</h3>'
      + '<p class="small muted">已交 ' + data.submitted + ' / ' + data.members + ' 人'
      + (data.system_average == null ? '' : ' · 系统规则平均 ' + data.system_average + ' 分')
      + (data.teacher_average == null ? '' : ' · 教练评分平均 ' + data.teacher_average + ' 分') + '</p>'
      + '<table class="work-table"><thead><tr><th>学生</th><th>AI 评分</th><th>教练给分</th><th>批改意见</th><th></th></tr></thead><tbody>'
      + (data.rows || []).map(row => '<tr><td>' + escapeHtml(row.username)
          + (row.score != null && row.evidence_available === false ? '<br><span class="small muted">依据已过期</span>' : '')
          + '</td>'
          + '<td>' + (row.score == null ? '<span class="small muted">未提交</span>' : row.score + ' 分') + '</td>'
          + '<td><input class="work-score" data-user="' + escapeHtml(row.username) + '" type="number" min="0" max="100" step="1" value="' + (row.teacher_score == null ? '' : row.teacher_score) + '"' + (row.score == null ? ' disabled' : '') + '></td>'
          + '<td><input class="work-comment" data-user="' + escapeHtml(row.username) + '" type="text" maxlength="500" value="' + escapeHtml(row.comment || '') + '" placeholder="指出要改的一点"' + (row.score == null ? ' disabled' : '') + '></td>'
          + '<td><button class="text-button" data-grade-user="' + escapeHtml(row.username) + '" type="button"' + (row.score == null ? ' disabled' : '') + '>保存</button></td></tr>').join('')
      + '</tbody></table><p id="work-status" class="small muted"></p></div>';
  } catch (error) { box.innerHTML = '<p class="empty-note">' + escapeHtml(error.message) + '</p>'; }
}
$('class-work')?.addEventListener('click', async event => {
  const results = event.target.closest('[data-work-results]');
  if (results) { state.openExamId = results.dataset.workResults; openWorkResults(results.dataset.workResults); return; }
  const edit = event.target.closest('[data-work-edit]');
  if (edit) { openWorkEditor(edit.dataset.workEdit); return; }
  const remove = event.target.closest('[data-work-del]');
  if (!remove) return;
  if (!window.confirm('删除这次布置？学生已交的卷子和成绩也会一起删掉。')) return;
  try {
    const response = await fetch('/api/classes/' + encodeURIComponent(state.classPageId) + '/exams/' + encodeURIComponent(remove.dataset.workDel), {method:'DELETE'});
    if (!response.ok) throw new Error('删除失败');
    await renderCoachWork(state.classPageId);
    await renderWorkMatrix(state.classPageId);
  } catch (error) { text('work-status', error.message); }
});
async function openWorkEditor(examId) {
  try {
    const response = await fetch('/api/classes/' + encodeURIComponent(state.classPageId) + '/exams', {cache:'no-store'});
    const data = await response.json();
    const item = (data.exams || []).find(exam => exam.id === examId);
    if (!item) throw new Error('找不到这次布置');
    state.editingWork = item;
    if ($('work-name')) $('work-name').value = item.title;
    if ($('work-kind')) $('work-kind').value = item.kind;
    if ($('work-term')) $('work-term').value = item.term || '';
    if ($('work-due')) {
      $('work-due').value = item.due_at ? Math.max(0, Math.round((item.due_at * 1000 - Date.now()) / 86400000)) : 0;
    }
    text('work-title', '编辑作业 / 考试');
    if (!$('work-dialog').open) $('work-dialog').showModal();
  } catch (error) { text('work-status', error.message); }
}
$('work-new')?.addEventListener('click', () => {
  state.editingWork = null;
  if ($('work-name')) $('work-name').value = '';
  if ($('work-due')) $('work-due').value = 7;
  text('work-title', '布置作业 / 考试');
  if ($('work-dialog') && !$('work-dialog').open) $('work-dialog').showModal();
});
$('work-cancel')?.addEventListener('click', () => $('work-dialog').close());
$('work-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const title = $('work-name').value.trim(); if (!title) return;
  $('work-create').disabled = true;
  try {
    const editing = state.editingWork;
    const url = editing
      ? '/api/classes/' + encodeURIComponent(state.classPageId) + '/exams/' + encodeURIComponent(editing.id)
      : '/api/classes/' + encodeURIComponent(state.classPageId) + '/exams';
    const response = await fetch(url, {
      method: editing ? 'PATCH' : 'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({title, kind: $('work-kind').value, due_days: Number($('work-due').value) || 0,
                           term: ($('work-term') ? $('work-term').value.trim() : ''),
                           sport: ($('work-sport') ? $('work-sport').value : 'basketball'),
                           target_checkins: ($('work-target-checkins') ? Math.max(1, Number($('work-target-checkins').value) || 1) : 1)})});
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : '布置失败');
    $('work-dialog').close(); $('work-name').value = ''; state.editingWork = null;
    await renderCoachWork(state.classPageId);
    await renderWorkMatrix(state.classPageId);
  } catch (error) { $('work-error').textContent = error.message; $('work-error').hidden = false; }
  finally { $('work-create').disabled = false; }
});
$('class-work-results')?.addEventListener('click', async event => {
  const button = event.target.closest('[data-grade-user]');
  if (!button) return;
  const username = button.dataset.gradeUser;
  const scoreInput = document.querySelector('.work-score[data-user="' + username + '"]');
  const commentInput = document.querySelector('.work-comment[data-user="' + username + '"]');
  const active = document.querySelector('.work-results');
  if (!active) return;
  const examId2 = state.openExamId;
  if (!examId2) return;
  button.disabled = true;
  try {
    const response = await fetch('/api/classes/' + encodeURIComponent(state.classPageId) + '/exams/' + encodeURIComponent(examId2) + '/grade', {
      method:'PUT', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({username, teacher_score: scoreInput && scoreInput.value !== '' ? Number(scoreInput.value) : null,
                            comment: commentInput ? commentInput.value : ''})});
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : '保存失败');
    text('work-status', '已保存 ' + username + ' 的成绩与批改');
  } catch (error) { text('work-status', error.message); }
  finally { button.disabled = false; }
});

// 学生端：查收作业与考试，并用自己最近一次分析交卷
function isOverdue(exam) {
  return !!(exam && exam.due_at && Date.now() / 1000 > exam.due_at);
}
async function renderStudentWork(classId) {
  const detail = $('class-detail'); if (!detail) return;
  const holder = document.createElement('div');
  holder.className = 'student-work';
  holder.innerHTML = '<h4>作业与考试</h4><p class="small muted">正在加载…</p>';
  detail.appendChild(holder);
  try {
    const [workResponse, historyResponse] = await Promise.all([
      fetch('/api/classes/' + encodeURIComponent(classId) + '/exams', {cache:'no-store'}),
      fetch('/api/account/history', {cache:'no-store'})
    ]);
    if (!workResponse.ok) throw new Error('加载失败');
    const work = await workResponse.json();
    const history = historyResponse.ok ? await historyResponse.json() : {records: []};
    const latest = (history.records || []).find(item => item.status === 'done');
    holder.innerHTML = '<h4>作业、打卡与考试</h4>' + ((work.exams || []).length ? work.exams.map(item => {
      const done = item.my_submission;
      const target = Number(item.target_checkins) || 1;
      const count = done ? (Number(done.checkins) || 1) : 0;
      const canSubmitMore = target > 1 && count < target && !isOverdue(item);
      const progressTag = target > 1 ? `<span class="small muted">打卡 ${count}/${target} 次</span>` : '';
      return '<div class="work-row"><div><strong>' + escapeHtml(item.title) + '</strong>'
        + '<span class="work-kind ' + (item.kind === 'homework' ? 'is-homework' : 'is-exam') + '">' + (item.kind === 'homework' ? '作业' : '考试') + '</span>'
        + progressTag
        + (item.due_at ? '<span class="small muted">截止 ' + escapeHtml(dateTime(item.due_at)) + '</span>' : '') + '</div>'
        + (done && !canSubmitMore ? '<span class="small muted">已交：' + done.score + ' 分</span>'
                : (isOverdue(item)
                    ? '<span class="small muted">已截止，如需补交请让老师延长截止时间</span>'
                    : (latest ? '<button class="button subtle" data-submit-work="' + escapeHtml(item.id) + '" data-task="' + escapeHtml(latest.task_id) + '" type="button">' + (target > 1 ? `用最近分析打卡（${count}/${target}）` : '用最近一次分析交卷') + '</button>'
                              : '<span class="small muted">先完成一次分析</span>'))) + '</div>';
    }).join('') : '<p class="empty-note">老师还没有布置作业或考试。</p>');
  } catch (error) { holder.innerHTML = '<h4>作业与考试</h4><p class="empty-note">' + escapeHtml(error.message) + '</p>'; }
}
if (typeof document.addEventListener === 'function') document.addEventListener('click', async event => {
  const button = event.target.closest('[data-submit-work]');
  if (!button) return;
  const classId = state.selectedClass;
  button.disabled = true;
  try {
    const response = await fetch('/api/classes/' + encodeURIComponent(classId) + '/exams/' + encodeURIComponent(button.dataset.submitWork) + '/submit', {
      method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({task_id: button.dataset.task})});
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : '交卷失败');
    button.textContent = '已交：' + data.score + ' 分';
  } catch (error) { button.textContent = error.message; }
  finally { button.disabled = false; }
});
if (typeof document.addEventListener === 'function') document.addEventListener('click', event => {
  const button = event.target.closest('[data-work-results]');
  if (button) state.openExamId = button.dataset.workResults;
}, true);

// 学期总表：学生 × 每次布置，完成/未完成一目了然，可导出 CSV
async function renderWorkMatrix(classId) {
  const box = $('work-matrix'); if (!box) return;
  const filter = $('work-term-filter');
  const term = state.workTerm || '';
  box.innerHTML = '<p class="small muted">正在加载学期总表…</p>';
  try {
    const response = await fetch('/api/classes/' + encodeURIComponent(classId) + '/workbook?term=' + encodeURIComponent(term), {cache:'no-store'});
    if (!response.ok) throw new Error('总表加载失败');
    const data = await response.json();
    if (filter) {
      filter.innerHTML = '<option value="">全部学期</option>' + (data.terms || []).map(item =>
        '<option value="' + escapeHtml(item) + '"' + (item === term ? ' selected' : '') + '>' + escapeHtml(item) + '</option>').join('');
    }
    const datalist = $('term-list');
    if (datalist) datalist.innerHTML = (data.terms || []).map(item => '<option value="' + escapeHtml(item) + '">').join('');
    if (!data.columns.length) { box.innerHTML = '<p class="empty-note">这个学期还没有布置作业或考试。</p>'; return; }
    box.innerHTML = '<div class="work-results"><h3>' + (term ? escapeHtml(term) + ' · ' : '') + '学期作业总表</h3>'
      + '<p class="small muted">共 ' + data.exams_count + ' 次布置 · ' + data.students_count + ' 名学生</p>'
      + '<div class="table-scroll"><table class="work-table"><thead><tr><th>学生</th>'
      + data.columns.map((col, index) => '<th title="' + escapeHtml(col.title) + '">' + (index + 1) + '·' + escapeHtml(col.title.slice(0, 6)) + '</th>').join('')
      + '<th>完成</th></tr></thead><tbody>'
      + data.rows.map(row => '<tr><td>' + escapeHtml(row.username) + '</td>'
          + row.cells.map(cell => '<td>' + (!cell.submitted ? '<span class="small muted">未提交</span>'
              : (!cell.done ? '<span class="work-miss">未完成</span>'
              : '<span class="work-ok">完成' + (cell.score == null ? '' : ' · ' + cell.score) + '</span>')) + '</td>').join('')
          + '<td><strong>' + row.done + '/' + row.total + '</strong></td></tr>').join('')
      + '</tbody></table></div></div>';
  } catch (error) { box.innerHTML = '<p class="empty-note">' + escapeHtml(error.message) + '</p>'; }
}
if (typeof document !== 'undefined' && document.getElementById) {
  const termFilter = document.getElementById('work-term-filter');
  if (termFilter) termFilter.addEventListener('change', event => { state.workTerm = event.target.value; renderWorkMatrix(state.classPageId); });
  const exportButton = document.getElementById('work-export');
  if (exportButton) exportButton.addEventListener('click', () => {
    if (!state.classPageId) return;
    window.location.href = '/api/classes/' + encodeURIComponent(state.classPageId) + '/workbook.xlsx?term=' + encodeURIComponent(state.workTerm || '');
  });
}

// 班级弹窗按角色分流：教练只看到"创建班级"，学生只看到"加入班级"。
function applyClassRoleView() {
  const createBlock = $('class-create-block'), joinBlock = $('class-join-block');
  if (!createBlock || !joinBlock) return;
  const isCoach = state.role === 'coach';
  createBlock.hidden = !isCoach;
  joinBlock.hidden = isCoach;
  const title = $('classes-title');
  if (title) title.textContent = isCoach ? '我的班级' : '加入班级';
}
if (typeof document !== 'undefined' && document.getElementById) {
  const openButton = document.getElementById('classes-open');
  if (openButton) openButton.addEventListener('click', applyClassRoleView);
  if (typeof document.addEventListener === 'function') document.addEventListener('click', event => {
    if (event.target.closest('#account-logout, #coach-logout')) applyClassRoleView();
  });
}
if (typeof document !== 'undefined' && document.getElementById) {
  const csvButton = document.getElementById('work-export-csv');
  if (csvButton) csvButton.addEventListener('click', () => {
    if (!state.classPageId) return;
    window.location.href = '/api/classes/' + encodeURIComponent(state.classPageId) + '/workbook.csv?term=' + encodeURIComponent(state.workTerm || '');
  });
}

// 各关键点的数值与得分（只出现在上传分析后的报告里）
function renderJointScores(report) {
  const box = $('joint-scores'); if (!box) return;
  const rows = (report.measurement_details || []).filter(row => row.available && row.value !== null && row.value !== undefined);
  if (!rows.length) { box.innerHTML = ''; return; }
  box.innerHTML = '<h4 class="joint-scores-title">各关键点数值与得分</h4>'
    + '<div class="joint-scores-grid">' + rows.map(row => {
        const value = number(row.value, row.unit === '躯干比' ? 2 : 1);
        const unit = row.unit === '躯干比' ? '' : row.unit;
        const score = row.score == null ? '—' : Math.round(row.score) + ' 分';
        return '<div class="joint-score"><span class="joint-name">' + escapeHtml(row.label) + '</span>'
          + '<strong class="joint-value">' + escapeHtml(String(value)) + escapeHtml(unit) + '</strong>'
          + '<span class="joint-mark">' + escapeHtml(score) + '</span></div>';
      }).join('') + '</div>';
}


// ===== 报告首屏三列仪表盘：左（分数/阶段/关节速度） 中（骨架图） 右（视频） =====
function layoutReportDashboard() {
  return;  // 临时停用：搬运区块破坏了滚动，改用 CSS 重排
}


// 「删除这次分析」和保留期限放在一起（只在渲染后移动一次，避免打断滚动）
function deleteNearRetention() {
  if (typeof document === 'undefined' || !document.getElementById) return;
  const button = document.getElementById('delete-current');
  const note = document.getElementById('report-retention');
  if (!button || !note || button.parentElement === note) return;
  note.appendChild(document.createTextNode(' '));
  note.appendChild(button);
}


// 动力指标布局由 css-v2/bundle.css 决定，JS 不再覆盖内联 grid 样式
function layoutMetricsGrid() {
  return;
}

// 让四个阶段与四行关节逐行对齐：每行包一个阶段和一个关节
function alignMetricsRows() {
  return;  // 布局改由 HTML/CSS 决定，JS 不再插手
}

// 候选帧按图片比例显示，不再撑满整行留出大片空白
function keyframeFit() {
  return;  // 布局改由 HTML/CSS 决定，JS 不再插手
}


// 删掉报告里那块「复拍时可参考 + 定位估计出手帧 + 算法候选帧」
function hideLegacyBlocks() {
  if (typeof document === 'undefined' || !document.getElementById) return;
  ['practice-label', 'lead-practice', 'jump-release', 'keyframe-image', 'keyframe-time'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    const host = el.closest('.practice') || el.closest('figure') || el;
    host.style.display = 'none';
  });
  const figure = document.querySelector('figure.keyframe');
  if (figure) figure.style.display = 'none';
  const jump = document.getElementById('jump-release');
  if (jump) jump.style.display = 'none';
}


// 让左侧文字提前换行，给右边留出空间
function narrowLeadText() {
  return;  // 布局改由 HTML/CSS 决定，JS 不再插手
}


// 报告页整体上移：压缩顶部与各区块之间的空白
function compactReportSpacing() {
  return;  // 布局改由 HTML/CSS 决定，JS 不再插手
}


// 把「阶段与角速度」整块放到分数右边
function pairMetricsWithScore() {
  return;  // 结构已在 HTML 里并排，无需搬 DOM
}


// 骨骼标注 + 原片对照播放：同一时间轴，支持慢动作
function initSyncPair() {
  if (typeof document === 'undefined' || !document.getElementById) return;
  const a = $('sync-skeleton'), b = $('sync-original');
  if (!a || !b || !state.task) return;
  const gBox = document.querySelector('.sync-pair .sync-grid');
  if (gBox) {
    gBox.style.display = 'grid';
    gBox.style.setProperty('display', 'flex', 'important');
    gBox.style.setProperty('flex-wrap', 'nowrap', 'important');
    gBox.style.setProperty('gap', '8px', 'important');
    Array.from(gBox.children).forEach(child => {
      child.style.setProperty('flex', '0 0 calc(50% - 4px)', 'important');
      child.style.setProperty('width', 'calc(50% - 4px)', 'important');
      child.style.setProperty('margin', '0', 'important');
      child.style.setProperty('min-width', '0', 'important');
    });
    gBox.style.setProperty('grid-template-columns', 'minmax(0, 1fr) minmax(0, 1fr)', 'important');
    gBox.style.setProperty('display', 'grid', 'important');
    gBox.style.gap = '8px';
    gBox.style.alignItems = 'start';
  }
  [a, b].forEach(v => { v.style.width = '100%'; v.style.height = 'auto'; v.style.maxHeight = '260px'; v.style.objectFit = 'contain'; });
  const annotated = (state.report && state.report.annotated_video) || '';
  const wantA = annotated ? '/api/video/' + encodeURIComponent(annotated) : '';
  const wantB = '/api/source/' + encodeURIComponent(state.task);
  if (a.getAttribute('data-src') !== wantA) { a.setAttribute('data-src', wantA); if (wantA) a.src = wantA; }
  if (b.getAttribute('data-src') !== wantB) { b.setAttribute('data-src', wantB); b.src = wantB; }
  if (a.dataset.wired !== '1') {
    // 打开页面时先停在出手帧，两边都显示画面，而不是黑屏
    const seekToRelease = () => {
      const target = Math.min((state.report && state.report.release_time) || 0.5, (a.duration || 2) - 0.05);
      if (!Number.isFinite(target)) return;
      a.currentTime = target; b.currentTime = target;
      if (seek && a.duration) seek.value = String(target / a.duration);
    };
    a.addEventListener('loadedmetadata', seekToRelease, { once: true });
    b.addEventListener('loadedmetadata', () => { if (a.currentTime) b.currentTime = a.currentTime; }, { once: true });
  }
  if (a.dataset.wired === '1') return;
  a.dataset.wired = '1';

  const seek = $('sync-seek'), timeLabel = $('sync-time'), playBtn = $('sync-play'), speed = $('sync-speed');
  const rate = () => Number(speed && speed.value) || 1;
  const applyRate = () => { a.playbackRate = rate(); b.playbackRate = rate(); };
  applyRate();
  if (speed) speed.addEventListener('change', applyRate);

  const syncFrom = source => {
    const other = source === a ? b : a;
    if (!other.readyState) return;
    if (Math.abs(other.currentTime - source.currentTime) > 0.2) other.currentTime = source.currentTime;
  };
  a.addEventListener('timeupdate', () => {
    syncFrom(a);
    syncPhaseLink(a.currentTime);
    if (seek && a.duration) { seek.value = String(a.currentTime / a.duration); }
    if (timeLabel) timeLabel.textContent = a.currentTime.toFixed(2) + ' 秒';
  });
  b.addEventListener('timeupdate', () => syncFrom(b));

  const toggle = () => {
    if (a.paused) { a.play(); b.play(); if (playBtn) playBtn.textContent = '暂停'; }
    else { a.pause(); b.pause(); if (playBtn) playBtn.textContent = '播放'; }
  };
  if (playBtn) playBtn.addEventListener('click', toggle);
  a.addEventListener('play', () => { b.play(); if (playBtn) playBtn.textContent = '暂停'; });
  a.addEventListener('pause', () => { b.pause(); if (playBtn) playBtn.textContent = '播放'; });
  if (seek) seek.addEventListener('input', () => {
    const target = Number(seek.value) * (a.duration || 0);
    a.currentTime = target; b.currentTime = target;
  });
  const step = delta => {
    const target = Math.max(0, Math.min((a.duration || 0), a.currentTime + delta));
    a.currentTime = target; b.currentTime = target;
  };
  const prev = $('sync-prev'), next = $('sync-next');
  if (prev) prev.addEventListener('click', () => step(-1 / ((state.report && state.report.fps) || 30)));
  if (next) next.addEventListener('click', () => step(1 / ((state.report && state.report.fps) || 30)));
}


// 阶段条与右上小框联动：播放时高亮当前阶段，点阶段跳到该段开始
function syncPhaseLink(time) {
  if (typeof document === 'undefined' || !document.getElementById) return;
  const segs = Array.from(document.querySelectorAll('#phase-strip .phase-seg'));
  segs.forEach(seg => {
    const start = Number(seg.dataset.start);
    const end = Number(seg.dataset.end);
    const active = time >= start && time < end;
    seg.classList.toggle('is-current', active);
    seg.style.outline = 'none';
  });
}
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('click', event => {
    const seg = event.target.closest && event.target.closest('#phase-strip .phase-seg');
    if (!seg) return;
    const a = document.getElementById('sync-skeleton');
    const b = document.getElementById('sync-original');
    const target = Number(seg.dataset.start) || 0;
    if (a) a.currentTime = target;
    if (b) b.currentTime = target;
    syncPhaseLink(target);
  });
  const compare = document.getElementById('sync-compare');
  if (compare) compare.addEventListener('click', () => {
    const original = document.getElementById('open-compare');
    if (original) original.click();
  });
}


// 用实测高度让右侧每个关节行与左侧阶段格严格对齐（不猜 CSS 优先级）
function alignMetricsRowsV2() {
  if (typeof document === 'undefined' || !document.querySelectorAll) return;
  const segs = Array.from(document.querySelectorAll('#phase-strip .phase-seg'));
  const rows = Array.from(document.querySelectorAll('#velocity-rows .velocity-row'));
  if (!segs.length || !rows.length) return;
  rows.forEach(row => { row.style.height = ''; row.style.minHeight = ''; });
  const stripBox = document.getElementById('phase-strip');
  const rowsBox = document.getElementById('velocity-rows');
  if (stripBox) { stripBox.style.marginTop = '0'; stripBox.style.paddingTop = '0'; }
  const bar = stripBox ? stripBox.querySelector('.phase-bar') : null;
  if (bar) { bar.style.marginTop = '0'; bar.style.marginBottom = '0'; }
  if (rowsBox) { rowsBox.style.display = 'flex'; rowsBox.style.flexDirection = 'column'; rowsBox.style.gap = '0px'; rowsBox.style.marginTop = '0'; rowsBox.style.paddingTop = '0'; }
  if (segs.length !== rows.length) return;  // 两段阶段 vs 四行关节：不做逐行等高
  const heights = segs.map(seg => Math.round(seg.getBoundingClientRect().height));
  rows.forEach((row, index) => {
    const height = heights[index];
    if (!height) return;
    row.style.boxSizing = 'border-box';
    row.style.height = height + 'px';
    row.style.minHeight = height + 'px';
    row.style.display = 'flex';
    row.style.alignItems = 'center';
    row.style.margin = '0';
  });
  // 右侧字号与左侧保持一致
  segs.forEach(seg => { seg.style.fontSize = '14px'; });
  rows.forEach(row => { row.style.fontSize = '14px'; });
  Array.from(document.querySelectorAll('#velocity-rows .velocity-row strong')).forEach(el => { el.style.fontSize = '15px'; });
}
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('resize', () => { try { alignMetricsRowsV2(); } catch (e) {} });
}


// 右上角视频对照：直接搬运两个 <video>，不依赖样式表
function buildTopVideoPair() {
  if (typeof document === 'undefined' || !document.getElementById) return;
  const slot = document.getElementById('top-video-slot');
  const annotated = document.getElementById('result-video');
  const original = document.getElementById('sync-original');
  if (!slot || !annotated || !original) return;
  if (slot.dataset.built === '1') return;
  slot.dataset.built = '1';

  // 原片地址在这里直接挂上，不依赖其他函数
  const annotatedName = (state.report && state.report.annotated_video) || '';
  if (annotatedName && !annotated.getAttribute('src')) {
    annotated.src = '/api/video/' + encodeURIComponent(annotatedName);
  }
  if (state.task && !original.getAttribute('src')) {
    original.src = '/api/source/' + encodeURIComponent(state.task);
  }
  original.addEventListener('error', () => {
    const note = document.createElement('p');
    note.className = 'small muted';
    note.textContent = '原片加载失败（服务器转码中，稍后刷新）';
    original.parentElement && original.parentElement.appendChild(note);
  }, { once: true });
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:8px;align-items:flex-start';

  // 模板骨骼面板（最左）：纯线条，无人物画面（仅篮球显示）
  const tplWrap = document.createElement('div');
  tplWrap.id = 'template-skeleton-wrap';
  tplWrap.style.cssText = 'flex:0 0 34%;min-width:0';
  tplWrap.innerHTML =
    '<canvas id="template-canvas" width="300" height="420" aria-label="职业球员模板骨骼" ' +
    'style="width:100%;height:auto;background:#fff;border:1px solid #e8e3da;border-radius:8px;display:block"></canvas>' +
    '<select id="template-select" aria-label="选择模板球员" ' +
    'style="font-size:12px;max-width:100%;margin-top:4px;padding:2px 4px"></select>' +
    '<p id="template-label" class="small muted" style="margin:2px 0 0;font-size:12px">模板骨骼</p>';
  row.appendChild(tplWrap);

  [[annotated, '骨骼标注'], [original, '原片']].forEach(([video, label]) => {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'flex:1 1 calc(32% - 6px);min-width:0';
    video.style.cssText = 'width:100%;height:auto;max-height:320px;object-fit:contain;background:#111;border-radius:8px;display:block';
    const caption = document.createElement('p');
    caption.className = 'small muted';
    caption.style.cssText = 'margin:4px 0 0';
    caption.textContent = label;
    wrap.appendChild(video);
    wrap.appendChild(caption);
    row.appendChild(wrap);
  });
  slot.appendChild(row);
  wireTemplateSkeleton();
  window.diagnoseVideo = () => {
    const info = v => ({ src: (v.currentSrc || v.src || '').slice(-40), ready: v.readyState, err: v.error && v.error.code, w: v.videoWidth });
    return JSON.stringify({ annotated: info(annotated), original: info(original) });
  };
  if (new URLSearchParams(location.search).get('debug') === '1') {
    setTimeout(() => {
      if (annotated.videoWidth > 0) return;
      const note = document.createElement('p');
      note.className = 'small muted';
      note.style.color = '#b64229';
      note.textContent = '骨骼视频未加载：' + (annotated.currentSrc || annotated.src || '无地址') +
        ' (ready=' + annotated.readyState + ', err=' + (annotated.error ? annotated.error.code : 'none') + ')';
      annotated.parentElement.appendChild(note);
    }, 1800);
  }
  // 把播放控件（播放/逐帧/倍速/进度条）也搬到这个位置
  const review = document.getElementById('video-review');
  const controls = document.createElement('div');
  controls.style.cssText = 'margin-top:10px'; 
  if (review) {
    ['transport', 'timeline'].forEach(cls => {
      const el = review.querySelector('.' + cls);
      if (el) { el.style.display = ''; controls.appendChild(el); }
    });
  }
  if (controls.children.length) slot.appendChild(controls);
  const releaseAt = Math.max(0.1, (state.report && state.report.release_time) || 0.5);
  const clipStart = (state.report && state.report.source_segment && state.report.source_segment.start_time) || 0;
  annotated.addEventListener('loadedmetadata', () => {
    const target = Math.min(releaseAt, Math.max(0.1, (annotated.duration || 2) - 0.1));
    try { annotated.currentTime = target; } catch (e) {}
  }, { once: true });
  original.addEventListener('loadedmetadata', () => {
    const target = Math.min(releaseAt + clipStart, Math.max(0.1, (original.duration || 2) - 0.1));
    try { original.currentTime = target; } catch (e) {}
  }, { once: true });
  window.seekPairToRelease = true;

  // 原片与骨骼同步：每次从当前 state.report 动态读取片段偏移量（避免二次查看报告沿用旧闭包）
  const getClipOffset = () => (state.report && state.report.source_segment && state.report.source_segment.start_time) || 0;
  const speed = document.getElementById('speed-selector');
  // 骨骼时间 -> 原片时间
  const toOriginal = t => Math.max(0, t + getClipOffset());
  // 原片时间 -> 骨骼时间
  const toAnnotated = t => Math.max(0, t - getClipOffset());
  const sync = () => { try { original.currentTime = toOriginal(annotated.currentTime || 0); } catch (e) {} };
  // 播放中持续纠偏：换算后偏差超过 0.12 秒就把原片拉回同一时刻
  annotated.addEventListener('timeupdate', () => {
    if (Math.abs(toAnnotated(original.currentTime || 0) - (annotated.currentTime || 0)) > 0.12) {
      sync();
    }
  });
  original.addEventListener('timeupdate', () => {
    if (Math.abs((annotated.currentTime || 0) - toAnnotated(original.currentTime || 0)) > 0.12) {
      try { annotated.currentTime = toAnnotated(original.currentTime || 0); } catch (e) {}
    }
  });
  [annotated, original].forEach(video => {
    video.addEventListener('play', () => {
      try { video.playbackRate = annotated.playbackRate || 1; } catch (e) {}
    });
  });
  annotated.addEventListener('play', () => { original.play().catch(() => {}); });
  annotated.addEventListener('pause', () => original.pause());
  annotated.addEventListener('seeked', sync);
  if (speed) speed.addEventListener('change', () => {
    const rate = Number(speed.value) || 1;
    annotated.playbackRate = rate;
    original.playbackRate = rate;
  });
}
if (typeof window !== 'undefined') { window.__buildTopVideoPair = buildTopVideoPair; }


// ===== 职业球员模板骨骼（纯线条，无人物画面） =====
const templateState = { data: null, loaded: false };

async function loadTemplateSkeleton(file) {
  try {
    const index = templateState.index || (templateState.index = await (await fetch('/templates/index.json', { cache: 'no-store' })).json());
    if (!index || !index.length) return;
    const meta = index.find(item => item.file === file) || index[0];
    const data = await (await fetch('/templates/' + meta.file, { cache: 'no-store' })).json();
    templateState.data = data;
    templateState.bounds = null;
    templateState.loaded = true;
    const label = document.getElementById('template-label');
    if (label) label.textContent = meta.player + ' · ' + meta.shot_type + '（模板）';
    const select = document.getElementById('template-select');
    if (select && !select.options.length) {
      select.innerHTML = index.map(item =>
        '<option value="' + item.file + '"' + (item.file === meta.file ? ' selected' : '') + '>' +
        escapeHtml(item.player) + '</option>').join('');
      select.addEventListener('change', () => {
        loadTemplateSkeleton(select.value).then(() => {
          const video = document.getElementById('result-video');
          drawTemplateSkeleton(video ? video.currentTime : 0);
        });
      });
    }
  } catch (error) { console.warn('模板加载失败', error); }
}

// 把报告时间映射到模板时间：以出手时刻为锚，前后按比例缩放
function mapToTemplateTime(reportTime) {
  const data = templateState.data;
  if (!data) return null;
  const reportRelease = state.report && state.report.release_time != null ? state.report.release_time : null;
  if (reportRelease == null) return data.frames[0].t;
  const first = data.frames[0].t, last = data.frames[data.frames.length - 1].t;
  const tplRelease = data.release_t;
  if (reportTime <= reportRelease) {
    const ratio = reportRelease > 0 ? reportTime / reportRelease : 0;
    return first + (tplRelease - first) * ratio;
  }
  const reportEnd = (state.report.total_frames && state.report.fps)
    ? state.report.total_frames / state.report.fps : reportRelease + 2;
  const ratio = reportEnd > reportRelease ? (reportTime - reportRelease) / (reportEnd - reportRelease) : 0;
  return tplRelease + (last - tplRelease) * Math.min(ratio, 1);
}

function nearestTemplateFrame(time) {
  const data = templateState.data;
  if (!data || !data.frames.length) return null;
  let best = data.frames[0], bestDiff = Infinity;
  for (const frame of data.frames) {
    const diff = Math.abs(frame.t - time);
    if (diff < bestDiff) { bestDiff = diff; best = frame; }
  }
  return best;
}

function drawTemplateSkeleton(reportTime) {
  const canvas = document.getElementById('template-canvas');
  if (!canvas || !templateState.data) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const mapped = mapToTemplateTime(reportTime);
  const frame = mapped == null ? null : nearestTemplateFrame(mapped);
  if (!frame) return;

  // 取整个模板的包围盒，统一缩放并居中（避免逐帧跳动）
  if (!templateState.bounds) {
    // 用分位数裁剪离群点（偶尔跟丢的人会造成极端坐标）
    const xs = [], ys = [];
    for (const f of templateState.data.frames) {
      for (const k of f.kp) {
        if (!k || k[2] < 0.4) continue;
        xs.push(k[0]); ys.push(k[1]);
      }
    }
    const pick = (arr, q) => {
      if (!arr.length) return 0;
      const sorted = arr.slice().sort((a, b) => a - b);
      return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * q)))];
    };
    templateState.bounds = {
      minX: pick(xs, 0.02), maxX: pick(xs, 0.98),
      minY: pick(ys, 0.02), maxY: pick(ys, 0.98),
    };
  }
  const b = templateState.bounds;
  const spanX = Math.max(b.maxX - b.minX, 0.8);
  const spanY = Math.max(b.maxY - b.minY, 1.6);
  const scale = Math.min((w * 0.84) / spanX, (h * 0.86) / spanY);
  const cx = w / 2 - ((b.minX + b.maxX) / 2) * scale;
  const cy = h / 2 + ((b.minY + b.maxY) / 2) * scale;
  const point = (x, y) => [cx + x * scale, cy - y * scale];

  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#2a2622';
  for (const [a, b] of templateState.data.edges) {
    const ka = frame.kp[a], kb = frame.kp[b];
    if (!ka || !kb || ka[2] < 0.3 || kb[2] < 0.3) continue;
    const [ax, ay] = point(ka[0], ka[1]);
    const [bx, by] = point(kb[0], kb[1]);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  }
  for (let i = 0; i < frame.kp.length; i++) {
    const k = frame.kp[i];
    if (!k || k[2] < 0.3) continue;
    if ([1, 2, 3, 4].includes(i)) continue;  // 眼睛耳朵不画点，头部单独画圆
    const [px, py] = point(k[0], k[1]);
    ctx.fillStyle = (i === 9 || i === 10) ? '#d9534f' : '#e07a2e';
    ctx.beginPath(); ctx.arc(px, py, i === 0 ? 8 : 5, 0, Math.PI * 2); ctx.fill();
  }
}

function wireTemplateSkeleton() {
  const video = document.getElementById('result-video');
  if (!video || video.dataset.templateWired === '1') return;
  video.dataset.templateWired = '1';
  loadTemplateSkeleton().then(() => drawTemplateSkeleton(video.currentTime || 0));
  video.addEventListener('timeupdate', () => drawTemplateSkeleton(video.currentTime));
  video.addEventListener('seeked', () => drawTemplateSkeleton(video.currentTime));
}
