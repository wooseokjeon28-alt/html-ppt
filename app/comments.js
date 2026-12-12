(() => {
  const id = location.pathname.split('/')[2], panel = document.querySelector('#comments-panel');
  if (!panel || !id) return;
  const frame=document.querySelector('#document-frame'), toggle=document.querySelector('#comments-toggle');
  const list=document.querySelector('#comment-list'), compose=document.querySelector('#comment-compose');
  const body=document.querySelector('#comment-body'), save=document.querySelector('#comment-save'), cancel=document.querySelector('#comment-cancel'), remove=document.querySelector('#comment-delete');
  const copy=document.querySelector('#comment-copy');
  const copiedContext=()=>{
    const saved=editingId?notes[editingId]:null, note=saved||pendingStoredNote, picked=note||selection;
    const pageIndex=note?(pageIndexOf(note)>=0?pageIndexOf(note):note.pageIndex):picked?.pageIndex;
    const title=document.querySelector('#document-title')?.value||'';
    const targets=picked?.targetIds||[];
    const rect=picked?.rect;
    const kind=picked?.kind==='element'?'요소':picked?.kind==='region'?'영역':'미상';
    return [`문서: ${title} (${id})`,`페이지: ${Number.isInteger(pageIndex)?pageIndex+1:'알 수 없음'} · ${picked?.pageId||'페이지 ID 없음'}`,note?`코멘트: #${note.number||noteNumber(note.id)} · ${note.id}`:'코멘트: 새 코멘트',`대상 종류: ${kind}`,`대상 ID: ${targets.length?targets.join(', '):'없음'}`,`대상 내용: ${picked?.snippet||'없음'}`,`영역 좌표(px): ${rect?`x ${rect.x}, y ${rect.y}, 너비 ${rect.width}, 높이 ${rect.height}`:'없음'}`,`요청:\n${body.value}`].join('\n');
  };
  const noteStatus=document.querySelector('#comment-status'), targetLabel=document.querySelector('#comment-target'), key='nai-comments-2027-v1';
  let notes={}, selection=null, loading=false, pendingNoteId=null, pendingStoredNote=null, savingNote=false, editingId=null, editBaseline='', composePoint=null;
  const revision=response=>response.headers.get('ETag');
  const status=(value,kind='message')=>{if(kind==='quiet'&&value){const message=document.createElement('span');message.dataset.statusKind='quiet';message.textContent=value;noteStatus.replaceChildren(message);}else noteStatus.textContent=value;};
  const hasDraft=()=>!compose.hidden && body.value!==editBaseline && (editingId ? true : !!body.value.trim());
  window.naiCommentHasDraft=hasDraft;
  const syncFrame=()=>{try{frame.contentWindow.dispatchEvent(new CustomEvent('nai-comments-render',{detail:notes}));}catch{}};
  const load=()=>{if(loading)return;loading=true;try{const storage=frame.contentWindow?.localStorage;if(!storage||frame.contentDocument?.URL==='about:blank')return;notes=JSON.parse(storage.getItem(key)||'{}');render();}catch(error){status(error.message);}finally{loading=false;}};
  const positionCompose=focus=>requestAnimationFrame(()=>{if(compose.hidden||!composePoint)return;const frameBox=frame.getBoundingClientRect(),rect=compose.getBoundingClientRect(),x=frameBox.left+composePoint.x,y=frameBox.top+composePoint.y;compose.style.left=`${Math.max(12,Math.min(document.documentElement.clientWidth-rect.width-12,x+16))}px`;compose.style.top=`${Math.max(12,Math.min(document.documentElement.clientHeight-rect.height-12,y+16))}px`;if(focus)body.focus();});
  const placeCompose=(point,focus=true)=>{const box=frame.getBoundingClientRect();composePoint={x:point?.x??box.width/2,y:point?.y??box.height/2};compose.hidden=false;positionCompose(focus);};
  const openCompose=(point, note=null, preserve=false)=>{
    const doc=frame.contentDocument, win=frame.contentWindow;
    win?.naiTextStyleEditor?.close?.();
    win?.naiImageEditor?.close?.();
    doc?.querySelector('[data-line-close]')?.click();
    doc?.querySelector('[data-background-close]')?.click();
    win?.naiLayoutEditor?.selectNodes?.([]);
    setOpen(false);
    editingId=note?.id||null; remove.hidden=!editingId; selection=note?null:selection; editBaseline=note?.body||''; if(!preserve)body.value=editBaseline;
    targetLabel.textContent=note?`코멘트 #${noteNumber(note.id)} · ${pageIndexOf(note)+1}페이지 · 수정 노트 편집`:`새 코멘트 · ${selection.pageIndex+1}페이지 · ${selection.snippet||'선택 영역'}`;
    const saveLabel=note?'변경 저장':'코멘트 저장'; save.setAttribute('aria-label',saveLabel); save.title=saveLabel; save.disabled=!body.value.trim(); placeCompose(point);
  };
  const closeCompose=()=>{compose.hidden=true;compose.style.left='';compose.style.top='';composePoint=null;};
  const setOpen=value=>{panel.hidden=!value;toggle.setAttribute('aria-expanded',String(value));if(value)load();};
  let suppressOutsideClick=false;
  const cancelCompose=()=>{body.value='';selection=null;pendingNoteId=null;pendingStoredNote=null;editingId=null;editBaseline='';closeCompose();frame.contentWindow.naiComments?.cancel();status('');};
  const suppressClick=event=>{if(!suppressOutsideClick||event.detail===0)return;suppressOutsideClick=false;event.preventDefault();event.stopImmediatePropagation();};
  const handleOutsideCompose=event=>{
    suppressOutsideClick=false;
    if(compose.hidden||event.target?.closest?.('#comment-compose,.comment-open,.comment-resolve,#comments-toggle,#comments-close'))return;
    if(event.target?.closest?.('.nai-comment-pin,.nai-comment-region,[data-comment-ui]'))return;
    if(hasDraft()||pendingStoredNote||savingNote){suppressOutsideClick=true;event.preventDefault();event.stopImmediatePropagation();saveNote();return;}
    cancelCompose();
  };
  document.addEventListener('pointerdown',handleOutsideCompose,true);
  document.addEventListener('click',suppressClick,true);
  const pageIndexOf=note=>[...(frame.contentDocument?.querySelectorAll('.page')||[])].findIndex(page=>page.dataset.editorId===note.pageId);
  const compareText=(a,b)=>a<b?-1:a>b?1:0;
  const orderedNotes=()=>Object.entries(notes).sort(([aId,a],[bId,b])=>compareText(String(a?.createdAt??''),String(b?.createdAt??''))||compareText(aId,bId));
  const noteNumber=noteId=>notes[noteId]?.number||orderedNotes().findIndex(([id])=>id===noteId)+1;
  const updateNote=async(noteId,note)=>{
    const current=JSON.parse(frame.contentWindow.localStorage.getItem(key)||'{}');
    notes={...current,[noteId]:note}; render();
    try{frame.contentWindow.localStorage.setItem(key,JSON.stringify(notes));}catch(error){throw new Error(`코멘트 편집을 보존했지만 브라우저 저장소에 기록하지 못했습니다. ${error.message}`);}
    if(await window.naiWorkspaceHostSave()===false)throw new Error('코멘트가 저장되지 않았습니다. 브라우저 편집은 보존했습니다. 다시 저장해 주세요.');
    notes=JSON.parse(frame.contentWindow.localStorage.getItem(key)||'{}');render();
  };
  const navigate=note=>{
    const doc=frame.contentDocument, pageIndex=pageIndexOf(note), select=doc?.querySelector('#slide-select');
    if(pageIndex<0){status('대상을 찾을 수 없습니다. 스크린샷에서 확인해 주세요.');return false;}
    const changingPage=!!select&&Number(select.value)!==pageIndex;
    if(changingPage){select.value=pageIndex;select.dispatchEvent(new Event('change'));}
    const target=note.targetIds?.map(targetId=>doc.querySelector(`[data-editor-id="${CSS.escape(targetId)}"]`)).find(Boolean);
    if(note.targetIds?.length&&!target){status('대상을 찾을 수 없습니다. 스크린샷에서 확인해 주세요.');return false;}
    const visual=target?.matches('img[data-image-style-id]')?doc.querySelector(`.image-style-frame[data-image-style-id="${CSS.escape(target.dataset.imageStyleId)}"]`)||target:target;
    if(visual){visual.style.outline='3px solid #bd4b3d';setTimeout(()=>visual.style.removeProperty('outline'),1800);}
    if(visual){const r=visual.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};}
    const slide=doc.querySelectorAll('.slide')[pageIndex],sr=slide.getBoundingClientRect(),scale=sr.width/(slide.offsetWidth||sr.width);
    return{x:sr.left+(note.rect.x+note.rect.width/2)*scale,y:sr.top+(note.rect.y+note.rect.height/2)*scale};
  };
  const render=()=>{
    list.replaceChildren();
    const entries=orderedNotes().map(([noteId,note],index)=>[noteId,note,note.number||index+1]);
    const add=(noteId,note,number,parent)=>{
      const item=document.createElement('li');item.className='comment-card';
      const open=document.createElement('button');open.type='button';open.className='comment-open';
      const image=document.createElement('img');image.alt='';image.loading='lazy';image.src=note.snapshot;
      const details=document.createElement('span');details.className='comment-details';
      const pageIndex=pageIndexOf(note),meta=document.createElement('small');meta.className='comment-meta';meta.textContent=`코멘트 #${number} · ${pageIndex>=0?`${pageIndex+1}페이지`:'페이지 없음'} · ${note.resolved?'완료':'대기 중'}`;
      const snippet=document.createElement('small');snippet.className='comment-snippet';snippet.textContent=note.snippet||(note.targetIds?.length?'선택한 요소':'영역 코멘트');
      const text=document.createElement('span');text.className='comment-text';text.textContent=note.body;
      details.append(meta,snippet,text);open.append(image,details);open.addEventListener('click',()=>{if(savingNote)return;if((hasDraft()||pendingStoredNote)&&editingId!==noteId){status('현재 코멘트를 먼저 저장하거나 취소해 주세요.');return;}const point=navigate(note);if(point&&editingId!==noteId)openCompose(point,note);});
      item.append(open);
      if(note.resolved){const reopen=document.createElement('button');reopen.type='button';reopen.className='comment-resolve';reopen.textContent='다시 요청';reopen.addEventListener('click',async()=>{if(savingNote)return;reopen.disabled=true;try{await updateNote(noteId,{...note,resolved:false});}catch(error){status(error.message);}finally{reopen.disabled=false;}});item.append(reopen);}
      parent.append(item);
    };
    const pending=document.createElement('ol');pending.className='comment-list';
    for(const [noteId,note,number] of entries.filter(([,note])=>!note.resolved))add(noteId,note,number,pending);
    list.append(pending);
    const done=entries.filter(([,note])=>note.resolved), history=document.createElement('details');history.className='comment-history';
    const summary=document.createElement('summary');summary.textContent=`완료(${done.length})`;history.append(summary);
    const old=document.createElement('ol');old.className='comment-list';for(const [noteId,note,number] of done)add(noteId,note,number,old);history.append(old);list.append(history);syncFrame();
  };
  toggle.addEventListener('click',()=>setOpen(panel.hidden));document.querySelector('#comments-close').addEventListener('click',()=>setOpen(false));
  cancel.addEventListener('click',cancelCompose);
  body.addEventListener('input',()=>{save.disabled=!body.value.trim();});
  copy.addEventListener('click',async()=>{if(savingNote)return;try{await navigator.clipboard.writeText(copiedContext());status('코멘트를 복사했습니다.','quiet');}catch{status('코멘트를 복사하지 못했습니다. 클립보드 권한을 확인해 주세요.');}});
  remove.addEventListener('click',async()=>{
    if(!editingId||savingNote)return;
    savingNote=true;remove.disabled=true;save.disabled=true;cancel.disabled=true;body.disabled=true;status('삭제 중','quiet');
    try{
      const head=await fetch(`/api/documents/${id}`,{method:'HEAD',cache:'no-store'});
      if(!head.ok)throw new Error('문서 revision을 확인하지 못했습니다.');
      const response=await fetch(`/api/documents/${id}/comments/${editingId}`,{method:'DELETE',headers:{'If-Match':revision(head)}});
      if(response.status===409)throw new Error('문서가 바뀌었습니다. 새로고침한 뒤 다시 삭제해 주세요.');
      if(!response.ok)throw new Error((await response.text()).slice(0,220));
      const iframeJSON=frame.contentWindow.JSON,current=iframeJSON.parse(frame.contentWindow.localStorage.getItem(key)||'{}'),latest=iframeJSON.parse(JSON.stringify((await response.json()).comments||{}));
      const base=iframeJSON.parse(frame.contentWindow.localStorage.getItem('nai-edits-file-base-v1')||'{}')[key]||{};
      const merge=frame.contentWindow.naiWorkspaceMerge.merge(base,current,latest);
      const nextMap=merge.conflicts.length?frame.contentWindow.naiWorkspaceMerge.resolve(merge.value,merge.conflicts,Object.fromEntries(merge.conflicts.map(conflict=>[JSON.stringify(conflict.path),'local']))):merge.value;
      delete nextMap[editingId];
      const numbered=Object.entries(nextMap).sort(([aId,a],[bId,b])=>compareText(String(a?.createdAt??''),String(b?.createdAt??''))||compareText(aId,bId));
      const used=new Set(numbered.map(([,note])=>note.number).filter(number=>Number.isInteger(number)&&number>0));let nextNumber=1;
      numbered.forEach(([noteId,note])=>{if(!Number.isInteger(note.number)||note.number<1){while(used.has(nextNumber))nextNumber++;nextMap[noteId]={...note,number:nextNumber};used.add(nextNumber++);}});
      notes=nextMap;render();body.value='';editingId=null;editBaseline='';closeCompose();
      try{frame.contentWindow.naiWorkspacePersist(key,JSON.stringify(nextMap));
        if(merge.conflicts.length){if(await window.naiWorkspaceHostSave()===false)throw new Error('다른 코멘트 편집 충돌을 해결한 뒤 다시 저장해 주세요.');notes=JSON.parse(frame.contentWindow.localStorage.getItem(key)||'{}');render();}
        status('코멘트를 삭제했습니다.','quiet');}
      catch(error){status(`코멘트는 삭제됐지만 브라우저 동기화에 실패했습니다. 다시 저장해 주세요. ${error.message}`);}
    }catch(error){status(`삭제되지 않음: ${error.message}`);}
    finally{savingNote=false;remove.disabled=false;save.disabled=!body.value.trim();cancel.disabled=false;body.disabled=false;}
  });
  const reposition=()=>{if(!compose.hidden)positionCompose(false);};
  let wiredFrameDocument=null;
  const wireFrame=()=>{const doc=frame.contentDocument,win=frame.contentWindow;if(!doc||doc===wiredFrameDocument)return;wiredFrameDocument=doc;win.addEventListener('pointerdown',handleOutsideCompose,true);win.addEventListener('click',suppressClick,true);win.addEventListener('scroll',reposition,true);win.addEventListener('nai-layout-change',reposition);};
  window.addEventListener('resize',reposition);window.addEventListener('scroll',reposition,true);
  window.addEventListener('message',event=>{
    if(event.origin!==location.origin||event.source!==frame.contentWindow||savingNote)return;
    if(event.data?.type==='nai-comment-selection'&&!savingNote){const preserveDraft=!editingId&&!compose.hidden;selection=event.data.selection;if(selection){if(editingId&&hasDraft()){status('현재 수정 중인 노트를 저장하거나 취소해 주세요.');return;}if(pendingStoredNote){status('저장 중인 노트를 먼저 다시 저장해 주세요.');return;}setOpen(false);editingId=null;editBaseline='';openCompose(selection.anchor,null,preserveDraft);}else selection=null;}
    if(event.data?.type==='nai-comment-open'){const note=notes[event.data.id];if(note){if((hasDraft()||pendingStoredNote)&&editingId!==note.id){status('현재 코멘트를 먼저 저장하거나 취소해 주세요.');return;}setOpen(false);const point=navigate(note);if(point&&editingId!==note.id)openCompose(point,note);}}
  });
  const setFrozen=value=>{
    if(value){const controls=[...panel.querySelectorAll('button,textarea'),...frame.contentDocument.querySelectorAll('button')];setFrozen.controls=controls.map(control=>[control,control.disabled]);setFrozen.frameInert=frame.inert;setFrozen.panelInert=panel.inert;frame.inert=true;panel.inert=true;for(const [control] of setFrozen.controls)control.disabled=true;frame.contentWindow.naiCommentBusy=true;}
    else{for(const [control,disabled] of setFrozen.controls||[])control.disabled=disabled;frame.inert=setFrozen.frameInert;panel.inert=setFrozen.panelInert;frame.contentWindow.naiCommentBusy=false;setFrozen.controls=null;}
  };
  const saveNote=async()=>{
    if(!body.value.trim()||savingNote)return;
    savingNote=true;const draft=body.value, picked=selection&&structuredClone(selection),bodyDisabled=body.disabled;save.disabled=true;cancel.disabled=true;body.disabled=true;copy.disabled=true;status('저장 중','quiet');
    try{
      if(editingId){await updateNote(editingId,{...notes[editingId],body:draft});body.value='';selection=null;editingId=null;editBaseline='';closeCompose();status('');return;}
      if(!picked&&!pendingStoredNote)return;
      if(typeof window.naiWorkspaceHostSave!=='function')throw new Error('편집기를 아직 저장할 수 없습니다.');
      if(await window.naiWorkspaceHostSave()===false)throw new Error('저장이 취소되어 코멘트 초안을 보존했습니다.');
      if(pendingStoredNote){const canonical={...pendingStoredNote,body:draft};await updateNote(canonical.id,canonical);pendingStoredNote=null;pendingNoteId=null;body.value='';selection=null;editBaseline='';closeCompose();status('');return;}
      if(!picked)return;
      const loadedSource=frame.contentDocument.querySelector('meta[name="nai-source-revision"]')?.content;
      setFrozen(true);
      const sourceCheck=await fetch(`/api/documents/${id}`,{method:'HEAD',cache:'no-store'}),currentSource=sourceCheck.headers.get('X-Source-Revision');
      if(picked.sourceRevision&&(loadedSource!==picked.sourceRevision||currentSource!==picked.sourceRevision))throw new Error('문서가 바뀌었습니다. 코멘트 초안을 보존했습니다. 영역을 다시 선택하세요.');
      if(frame.contentWindow.naiComments?.materialSnapshot()!==picked.materialSnapshot)throw new Error('문서 배치가 바뀌었습니다. 코멘트 초안을 보존했습니다. 영역을 다시 선택하세요.');
      if(!sourceCheck.ok)throw new Error('문서 revision을 확인하지 못했습니다. 코멘트 초안을 보존했습니다.');
      const response=await fetch(`/api/documents/${id}/snapshot`,{method:'POST',headers:{'Content-Type':'application/json','If-Match':revision(sourceCheck)},body:JSON.stringify({pageIndex:picked.pageIndex,region:picked.rect})});
      if(response.status===409)throw new Error('문서가 바뀌었습니다. 코멘트 초안을 보존했습니다. 다시 선택해 주세요.');if(!response.ok)throw new Error('화면 캡처에 실패했습니다. 다시 저장해 주세요.');
      if(frame.contentWindow.naiComments?.materialSnapshot()!==picked.materialSnapshot)throw new Error('문서 배치가 바뀌었습니다. 코멘트 초안을 보존했습니다. 영역을 다시 선택해 주세요.');
      const captured=await createImageBitmap(new Blob([await response.arrayBuffer()],{type:'image/png'}));let scale=Math.min(1,960/Math.max(captured.width,captured.height)),snapshotBlob=null;
      for(let attempt=0;attempt<7;attempt++){const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(captured.width*scale));canvas.height=Math.max(1,Math.round(captured.height*scale));canvas.getContext('2d').drawImage(captured,0,0,canvas.width,canvas.height);snapshotBlob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(snapshotBlob&&snapshotBlob.size<=900*1024)break;scale*=.78;}
      captured.close();if(!snapshotBlob||snapshotBlob.size>900*1024)throw new Error('스크린샷 크기를 줄이지 못했습니다. 영역을 작게 선택해 주세요.');
      const bytes=new Uint8Array(await snapshotBlob.arrayBuffer());let binary='';for(let start=0;start<bytes.length;start+=0x8000)binary+=String.fromCharCode(...bytes.subarray(start,start+0x8000));
      const snapshot=`data:image/png;base64,${btoa(binary)}`,noteId=pendingNoteId||(pendingNoteId=crypto.randomUUID());
      const note={id:noteId,body:draft,pageId:picked.pageId,pageIndex:picked.pageIndex,targetIds:picked.targetIds,kind:picked.kind,rect:picked.rect,snippet:picked.snippet,createdAt:new Date().toISOString(),resolved:false,snapshot,sourceRevision:loadedSource};
      const created=await fetch(`/api/documents/${id}/comments`,{method:'POST',headers:{'Content-Type':'application/json','If-Match':revision(response)},body:JSON.stringify({note})});
      if(created.status===409)throw new Error('문서가 바뀌었습니다. 코멘트 초안을 보존했습니다. 다시 선택해 주세요.');if(!created.ok)throw new Error((await created.text()).slice(0,220));
      const storedNote=(await created.json()).note;pendingNoteId=storedNote.id;pendingStoredNote=storedNote;
      setFrozen(false);
      try{await updateNote(storedNote.id,storedNote);pendingStoredNote=null;pendingNoteId=null;body.value='';selection=null;editBaseline='';closeCompose();status('');}
      catch(error){notes={...notes,[storedNote.id]:storedNote};render();status(`코멘트는 저장됐지만 편집기와 합치지 못했습니다. ${error.message}`);}
    }catch(error){status(`저장되지 않음: ${error.message}`);}
    finally{if(setFrozen.controls)setFrozen(false);savingNote=false;body.disabled=bodyDisabled;copy.disabled=false;cancel.disabled=false;save.disabled=!body.value.trim();}
  };
  save.addEventListener('click',saveNote);
  frame.addEventListener('load',()=>{load();wireFrame();});load();if(frame.contentDocument?.readyState==='complete')wireFrame();
})();
