(() => {
  if (customElements.get("kyro-assistant")) return;
  // Single place for adapting asset paths, API origin, and SPA navigation.
  const kyroApiBase = () => (window.__KYRO_API_BASE__ || "").replace(/\/+$/, "");
  const kyroAssetBase = () => (window.__KYRO_ASSET_BASE__ || "").replace(/\/+$/, "");
  const kyroApi = path => kyroApiBase() + path;
  const kyroAsset = path => kyroAssetBase() + path;
  const kyroCreds = () => (kyroApiBase() ? "include" : "same-origin");
  const kyroGo = url => {
    if (!url) return;
    if (typeof window.__KYRO_NAVIGATE__ === "function" && /^\/(?!\/)/.test(url)) {
      window.__KYRO_NAVIGATE__(url);
    } else {
      location.assign(url);
    }
  };
  // The dashboard is another view of the same animated character, not a second
  // assistant. Its lifecycle follows the dashboard even on client-side navigation.
  customElements.define("kyro-hero", class extends HTMLElement {
    connectedCallback(){
      this.hidden=!!document.querySelector("kyro-assistant[data-no-model]");
      if(!this.canvas){
        const button=document.createElement("button");
        button.type="button";
        button.setAttribute("aria-label","Talk to Kyro");
        button.onclick=()=>document.querySelector("kyro-assistant")?.open?.();
        this.canvas=document.createElement("canvas");
        this.canvas.setAttribute("aria-hidden","true");
        button.append(this.canvas);
        this.append(button);
      }
      document.dispatchEvent(new Event("kyro-hero-change"));
    }
    disconnectedCallback(){ document.dispatchEvent(new Event("kyro-hero-change")); }
  });
  class Kyro extends HTMLElement {
    connectedCallback() {
      if (this.shadowRoot) return;
      const root = this.attachShadow({mode:"open"});
      root.innerHTML = `
      <style>
      :host{position:fixed;right:18px;bottom:max(20px,env(safe-area-inset-bottom));z-index:99990;font:14px/1.5 system-ui,sans-serif;color:#FFFFFF;text-align:left;color-scheme:dark}
      *{box-sizing:border-box} [hidden]{display:none!important}
      button,input,a{font:inherit;color:inherit}
      button,a{cursor:pointer;border:none;background:rgba(255,255,255,.07);border-radius:13px;padding:8px 11px;text-decoration:none;transition:background-color .16s ease,transform .16s cubic-bezier(.22,1,.36,1),border-color .16s ease,box-shadow .16s ease}
      button:hover,a:hover,button[aria-pressed=true]{background:#163063;color:#FFFFFF}
      button:active{transform:scale(0.96)}
      button:disabled{opacity:.5}button:focus-visible,a:focus-visible,input:focus-visible{outline:2px solid #F97316}
      #launch{display:flex;align-items:center;gap:9px;background:linear-gradient(120deg,#06080E,#0E1F42);border:1px solid rgba(249,115,22,.72);box-shadow:0 8px 30px rgba(5,8,17,.6),0 0 18px rgba(249,115,22,.22);border-radius:40px;padding:5px 16px 5px 6px;font-weight:700;letter-spacing:.4px;animation:kyroLaunchPulse 3.4s ease-in-out infinite}
      #launch:hover{transform:translateY(-2px);border-color:#FB923C;box-shadow:0 12px 34px rgba(5,8,17,.75),0 0 24px rgba(249,115,22,.36)}
      @keyframes kyroLaunchPulse{0%,100%{box-shadow:0 8px 30px rgba(5,8,17,.6),0 0 16px rgba(249,115,22,.20)}50%{box-shadow:0 10px 32px rgba(5,8,17,.7),0 0 26px rgba(249,115,22,.42)}}
      img{width:48px;height:48px;object-fit:contain;border-radius:50%;background:radial-gradient(rgba(249,115,22,.35),transparent)}
      #badge{color:#FB923C;font-size:12px}
      #compact{position:absolute;right:calc(100% + 6px);bottom:0;display:flex;gap:5px;align-items:center}
      #compact button{background:#091326;border:1px solid rgba(249,115,22,.5);border-radius:24px;font-weight:600;white-space:nowrap;font-size:12px;min-height:38px;box-shadow:0 4px 16px rgba(5,8,17,.45)}
      #compact button:hover{background:#163063}
      #compact #endMic{color:#FED7AA}
      #compact #quiet{color:#FB923C}
      @media(max-width:380px){#compact{flex-direction:column;align-items:end}}
      section{width:min(385px,calc(100vw - 32px));height:min(640px,calc(100dvh - 44px));display:flex;flex-direction:column;border-radius:26px;background:radial-gradient(ellipse at top left,rgba(22,48,99,.75),transparent 54%),radial-gradient(ellipse at bottom right,rgba(249,115,22,.12),transparent 52%),#07090F;border:1px solid rgba(255,255,255,.14);box-shadow:0 24px 80px rgba(0,0,0,.72);overflow:hidden;animation:kyroPanelIn .26s cubic-bezier(.22,1,.36,1) both}
      @keyframes kyroPanelIn{from{opacity:0;transform:translateY(14px) scale(.95)}to{opacity:1;transform:none}}
      @keyframes kyroMsgIn{from{opacity:0;transform:translateY(7px) scale(.98)}to{opacity:1;transform:none}}
      header,nav,form{display:flex;align-items:center;gap:7px;padding:12px 15px}
      header b{font-size:20px}header div{flex:1}small{display:block;color:#FB923C;font-size:11px}
      nav{padding-block:0 10px;border-bottom:1px solid rgba(255,255,255,.10)}nav button{flex:1;font-weight:600}
      nav button[aria-pressed=true]{background:linear-gradient(135deg,#EA580C,#F97316);color:#fff}
      main{flex:1;overflow:auto;overscroll-behavior:contain;padding:15px;scrollbar-width:thin}
      article,a{display:block;white-space:pre-wrap;overflow-wrap:anywhere;background:#0E172B;border:1px solid rgba(255,255,255,.07);border-radius:5px 17px 17px;padding:12px 14px;margin-bottom:10px;animation:kyroMsgIn .22s cubic-bezier(.22,1,.36,1) both}
      .user{background:linear-gradient(135deg,#EA580C,#F97316);border-color:transparent;color:#fff;margin-left:15%;border-radius:17px 5px 17px 17px}
      article button,aside button{font-size:12px;color:#FED7AA;margin:6px 4px 0 0}
      h4{color:#FB923C;margin:8px 0;font-size:12px;letter-spacing:1px;text-transform:uppercase}
      form{padding-block:8px}input{flex:1;min-width:0;border:1px solid rgba(255,255,255,.16);border-radius:14px;background:#05070B;padding:11px;font-size:16px}
      input:focus{border-color:#F97316;outline:none}
      #send{background:linear-gradient(135deg,#EA580C,#F97316);color:#FFFFFF;font-weight:700}
      #send:hover{filter:brightness(1.1)}
      #status{padding:0 16px;color:#FB923C;font-size:12px}
      #peek{max-width:245px;position:absolute;right:0;bottom:70px;background:#091326;box-shadow:0 10px 30px rgba(0,0,0,.55);border:1px solid rgba(249,115,22,.45);text-align:left;overflow-wrap:anywhere;animation:kyroMsgIn .25s ease both}
      section{width:min(446px,calc(100vw - 32px));height:min(720px,calc(100dvh - 44px))}
      section.wide{width:min(760px,calc(100vw - 32px));height:calc(100dvh - 44px)}
      main{position:relative;min-height:0;line-height:1.62}
      .answer{white-space:normal;background:#0C1426;padding:14px 16px;border:1px solid rgba(255,255,255,.10)}
      .answer p,.answer ul,.answer ol{margin:0 0 10px}
      .answer ul,.answer ol{padding-left:20px}
      li::marker{color:#F97316}
      .answer h3{font-size:16px;line-height:1.4;margin:12px 0;color:#FED7AA}
      .answer strong{color:#fff}
      .answer pre{background:#05070B;overflow:auto;padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,.08)}
      .entry{border-left:2px solid #F97316;background:#080F1E;border-radius:0 12px 12px 0;padding:10px 12px;margin:8px 0}
      .entry div:first-child,.entry small{color:#FB923C;font-size:12px;font-weight:650;letter-spacing:.3px}
      .entry div:nth-child(2){font-size:15px;font-weight:650;margin-bottom:4px}
      .entry div:nth-child(n+4){color:#CBD5E1;font-size:13px;margin-top:6px}
      .tools{display:flex;gap:5px;flex-wrap:wrap}
      #stop{color:#FB923C;padding:4px 10px;font-size:12px}
      .agent-trace{background:#080F1E;border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:9px 11px;margin:0 0 10px;font-size:12px;animation:agIn .22s ease-out}
      .agent-trace summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:8px;font-weight:600;color:#FED7AA;user-select:none}
      .agent-trace summary::-webkit-details-marker{display:none}
      .ag-pulse{width:8px;height:8px;border-radius:50%;background:#F97316;box-shadow:0 0 8px #F97316;animation:agPulse 1.1s infinite ease-in-out;flex-shrink:0}
      .ag-pulse.done{animation:none;background:#34d399;box-shadow:none}
      .ag-list{margin-top:8px;display:flex;flex-direction:column;gap:6px;border-left:1.5px solid #163063;padding-left:10px;margin-left:3px}
      .ag-step{display:flex;align-items:flex-start;gap:7px;animation:agIn .2s ease-out}
      .ag-spin{width:13px;height:13px;border:2px solid rgba(249,115,22,.28);border-top-color:#F97316;border-radius:50%;animation:agSpin .75s linear infinite;flex-shrink:0;margin-top:2px}
      .ag-ok{color:#34d399;font-weight:700;font-size:12px;line-height:1.3;flex-shrink:0}
      .ag-name{color:#FFFFFF;font-weight:600}
      .ag-desc{color:#94a3b8;font-size:11.5px;display:block}
      .ag-shimmer{background:linear-gradient(90deg,#94a3b8 0%,#FFFFFF 50%,#94a3b8 100%);background-size:200% 100%;-webkit-background-clip:text;color:transparent;animation:agShimmer 1.4s infinite linear}
      .excuse-line{color:#FED7AA;font-style:italic;margin:0 0 8px;padding-bottom:6px;border-bottom:1px dashed rgba(255,255,255,.15);animation:agIn .2s ease-out}
      @keyframes agSpin{to{transform:rotate(360deg)}}
      @keyframes agPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(.82)}}
      @keyframes agShimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}
      @keyframes agIn{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:translateY(0)}}
      @media(max-width:420px){header,form{padding:9px;gap:4px}header button{padding:7px}header small{display:none}header img{width:35px;height:35px}main{padding:9px}}
      #launch{position:relative;justify-content:center;min-width:102px;min-height:38px;padding:6px 14px;box-shadow:0 6px 22px rgba(5,8,17,.55);isolation:isolate}
      #avatar{position:relative;display:block;width:122px;height:132px;flex:none;pointer-events:none;isolation:isolate}
      #avatar canvas{position:relative;z-index:1;filter:drop-shadow(0 4px 8px rgba(5,8,17,.6))}
      #avatar:before,#avatar:after{content:"";position:absolute;pointer-events:none}
      #avatar:before{inset:7% 5% 0;background:radial-gradient(ellipse,rgba(249,115,22,.32),transparent 70%)}
      #avatar:after{inset:auto 17% 3%;height:10%;border-radius:100%;border:1px solid #FB923C;background:radial-gradient(ellipse,rgba(249,115,22,.35),rgba(14,31,66,.65));box-shadow:0 0 14px rgba(249,115,22,.42)}
      #launch #avatar{position:absolute;bottom:94%;left:50%;transform:translateX(-50%);pointer-events:auto}
      #launch #avatar[data-mirrored]{visibility:hidden;pointer-events:none}
      #launch:has(#avatar[data-mirrored])::before{content:"";width:8px;height:8px;border-radius:50%;background:#F97316;box-shadow:0 0 9px #F97316}
      #avatar:not([data-ready]){width:56px;height:60px}
      #avatar:not([data-ready]):before{content:"K";display:grid;place-items:center;font-weight:800;font-size:23px;border-radius:50%;background:#0E1F42;color:#FB923C;border:1px solid rgba(249,115,22,.45)}
      #avatar:not([data-ready]) canvas{opacity:0}
      #peek{bottom:60px;right:120%;width:min(225px,calc(100vw - 175px))}
      header{padding:2px 12px 0 3px;background:radial-gradient(ellipse at 15% 105%,rgba(22,48,99,.55),transparent 60%)}
      header div{min-width:0}
      #stageButton{padding:0;background:none}
      #stageButton:hover{filter:brightness(1.1)}
      #mood{display:block;color:#FB923C;font-weight:600;font-size:12px}
      #actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
      #actions button{font-size:11px;padding:4px 8px;border:1px solid rgba(255,255,255,.16)}
      #focus{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex-shrink:0}
      #motion[aria-pressed=true]{color:#FB923C}
      #pages{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
      #pages a{margin:0;text-transform:capitalize}
      #pages a:hover{background:#163063}
      #voice{font-size:12px;white-space:nowrap}
      nav{padding:5px 10px;gap:3px}nav button{padding:7px 4px}
      @media(max-width:520px),(max-height:620px){
        :host{right:10px;bottom:max(12px,env(safe-area-inset-bottom))}
        #avatar{width:88px;height:98px}
        #launch #avatar{width:80px;height:88px}
        #launch{min-width:82px;font-size:12px}
        section,section.wide{width:min(446px,calc(100vw - 20px));height:calc(100dvh - 24px)}
        header{gap:4px;padding:0 6px}header b{font-size:16px}#actions{gap:2px}#actions button{padding:3px 6px}
        #expand{display:none}#mood{font-size:11px}
      }
      @media(max-height:480px){header #avatar{width:54px;height:60px}#actions{display:none}nav{padding:1px 5px}}
      </style>
      <button id="peek" hidden></button>
      <button id="launch" aria-label="Open Kyro"><span id="avatar" aria-hidden="true"></span>Kyro <span id="badge"></span></button>
      <div id="compact" hidden>
        <button id="endMic" hidden aria-label="Turn off microphone">Turn mic off</button>
        <button id="quiet" hidden aria-label="Stop Kyro speaking">■ Stop</button>
      </div>
      <section hidden aria-label="Kyro companion">
        <header><button id="stageButton" aria-label="Wave to Kyro" title="Wave to Kyro"></button><div><b>Kyro</b><small id="mood">Ready to help</small>
        <div id="actions"><button id="walk">Walk</button><button id="motion" aria-pressed="false">Pause</button></div></div>
        <button id="voice" aria-pressed="false">Voice off</button><button id="expand" aria-label="Expand chat" aria-pressed="false">⛶</button><button id="close" aria-label="Minimize Kyro" title="Minimize and keep talking">−</button></header>
        <nav><button>Chat</button><button>Today</button><button>Plans</button><button>Pages</button></nav>
        <button id="focus" hidden></button>
        <main aria-live="polite"></main><button id="stop" hidden>Stop reading</button><div role="status" id="status"></div>
        <form><button type="button" id="mic" aria-label="Start voice input">Mic</button><input maxlength="3000" aria-label="Message Kyro" placeholder="Ask Kyro…" required autocomplete="off"><button id="send">Send</button></form>
      </section>`;
      const $ = s => root.querySelector(s);
      const panel = $("section"), launch = $("#launch"), main = $("main"), input = $("input"), status = $("#status");
      let tab = "Chat", state={chat:[],plans:[],items:[]}, busy = false, voice = false, listening = false, micDesired = false, speaking = false, lastReminder;
      const role = this.getAttribute("portal");
      const micKey = () => "kyro-mic:" + role + ":" + (this.getAttribute("account") || state.account);
      let autoMic = true, voiceChosen = false;
      function readMicPreference(){
        try { autoMic = sessionStorage.getItem(micKey()) !== "off"; } catch {}
      }
      readMicPreference();
      function rememberMic(on) {
        autoMic = on;
        try { sessionStorage.setItem(micKey(), on ? "on" : "off"); } catch {}
      }
      const updateBadge = () => {
        const playing = speaking || queuePlaying;
        const mic = listening || micDesired;
        $("#mic").setAttribute("aria-label", mic ? "Stop voice input" : "Start voice input");
        $("#mic").setAttribute("aria-pressed",String(mic));
        $("#mic").textContent=mic?"Stop":"Mic";
        $("#compact").hidden=!panel.hidden || launch.hidden || !(playing || mic);
        $("#quiet").hidden=!playing;
        $("#endMic").hidden=!mic;
        if(playing || mic) $("#peek").hidden=true;
        if (playing) $("#badge").textContent = "Speaking";
        else if (listening) $("#badge").textContent = "Listening";
        else if (mic && busy) $("#badge").textContent = "Thinking";
        else if (voice) $("#badge").textContent = "Voice on";
        else $("#badge").textContent = state.items.length + state.plans.length || "";
      };
      const subject = p => p.study_focus || p.courses?.map(c=>c.subject && c.subject!=="General" ? c.subject : c.name).join(", ") || p.assignment_subjects?.join(", ");
      $("#focus").onclick=()=>{
        const text=prompt("What subject should Kyro focus on? Leave blank to use your courses.",state.profile.study_focus);
        if(text!==null) request("focus",{text});
      };
      const add = (parent, tag, text, action) => {
        const el = document.createElement(tag);
        el.textContent = text;
        if (action) el.onclick = action;
        parent.append(el);
        return el;
      };
      $("#expand").onclick=()=>{
        const wide=panel.classList.toggle("wide");
        $("#expand").setAttribute("aria-pressed",wide);
        $("#expand").setAttribute("aria-label",wide?"Shrink chat":"Expand chat");
      };
      // Only create known elements. Model output never becomes executable HTML.
      function inline(parent,text) {
        for (const token of text.split(/(\*\*[^*]+\*\*|`[^`]+`|<br\s*\/?>)/gi)) {
          if (/^<br/i.test(token)) add(parent,"br","");
          else if (token.startsWith("**")) add(parent,"strong",token.slice(2,-2));
          else if (token.startsWith("`")) add(parent,"code",token.slice(1,-1));
          else parent.append(token);
        }
      }
      function format(card,text) {
        card.classList.add("answer");
        let list, code, headers;
        const lines=text.replace(/\r/g,"").split("\n");
        const cells=line=>line.trim().replace(/^\||\|$/g,"").split("|").map(c=>c.trim());
        for(let i=0;i<lines.length;i++) {
          const line=lines[i].trim();
          if(line.startsWith("```")) {code=code?null:add(card,"pre","");continue;}
          if(code){code.append(lines[i]+"\n");continue;}
          if(line.includes("|") && cells(lines[i+1]||"").every(c=>/^:?-{2,}:?$/.test(c))) {
            headers=cells(line); i++; list=null; continue;
          }
          if(headers && line.includes("|")) {
            const entry=add(card,"div","");
            entry.className="entry";
            cells(line).forEach((cell,j)=>{
              if(!cell) return;
              const field=add(entry,"div","");
              if(headers[j] && (j>2 || !/time|day|date/i.test(headers[0]))) inline(add(field,"small",""),headers[j]);
              inline(field,cell);
            });
            continue;
          }
          headers=null;
          const bullet=line.match(/^([-*•]|\d+[.)])\s+(.+)/);
          if(bullet){
            const tag=/^\d/.test(bullet[1])?"ol":"ul";
            if(list?.localName!==tag) list=add(card,tag,"");
            inline(add(list,"li",""),bullet[2]);continue;
          }
          list=null;
          if(!line || /^[-*_]{3,}$/.test(line)) continue;
          const heading=line.match(/^#{1,6}\s+(.+)/);
          inline(add(card,heading?"h3":"p",""),heading?heading[1]:line);
        }
      }
      const render = () => {
        for (const btn of root.querySelectorAll("nav button")) btn.setAttribute("aria-pressed",btn.textContent===tab);
        main.replaceChildren();
        if (tab==="Pages") {
          add(main,"h4","Open a page");
          const grid=add(main,"div","");
          grid.id="pages";
          for(const [label,url] of Object.entries(state.pages||{})){
            add(grid,"a",label+" ↗").href=url;
          }
          if(!grid.children.length) add(main,"p","Loading your available pages…");
        } else if (tab==="Today") {
          add(main,"h4","This week & outstanding tasks");
          for (const [title,url] of state.items) {
            const a = add(main,"a",title+" ↗");
            a.href=url;
            a.rel="noreferrer";
          }
          if (!state.items.length) add(main,"article","Nothing scheduled here yet.");
        } else if (tab==="Plans") {
          add(main,"h4","Your saved plans");
          if (!state.plans.length) add(main,"article","Ask for a study plan, then select Save plan under my answer.");
          for (const plan of state.plans) {
            const card=add(main,"article","");
            format(card,plan.body);
            add(card,"button","✓ Done",()=>request("done",{id:plan.id}));
          }
        } else {
          if (!state.chat.length) {
            const p=state.profile || {};
            const topic=subject(p);
            add(main,"article","Hi"+(p.name?" "+p.name:"")+"! I’m Kyro. "+
              (topic?"What would you like to explore in "+topic+"?":"Which subject would you like to work on today?"));
          }
          for (const msg of state.chat) {
            const card=add(main,"article",msg.content);
            card.className=msg.role;
            if (msg.role==="assistant") {
              card.replaceChildren();
              format(card,msg.content);
              const tools=add(card,"div","");
              tools.className="tools";
              card.prepend(tools);
              add(tools,"button","Save plan",()=>request("save",{text:msg.content}));
              add(tools,"button","Read aloud",()=>speak(msg.content));
              const copy=add(tools,"button","Copy",async()=>{
                try {await navigator.clipboard.writeText(msg.content); copy.textContent="Copied";}
                catch {copy.textContent="Select text to copy";}
              });
            }
          }
          if(state.suggestion) add(main,"a","Open "+state.suggestion[0]+" →").href=state.suggestion[1];
          const chips=add(main,"aside","");
          for (const text of ["Plan my day","Quiz me","Join class"]) add(chips,"button",text,()=>ask(text));
        }
        const latest=main.querySelector("article:last-of-type");
        main.scrollTop=tab==="Chat" && latest?Math.min(main.scrollHeight-main.clientHeight,latest.offsetTop-10):0;
      };
      let playback=0;
      const synth=window.speechSynthesis;
      let audio, source, utterance, watchdog, meter;
      const samples=new Float32Array(512);
      const life=new AbortController();
      const stage=$("#avatar"), mood=$("#mood");
      let motionUntil=0, motion="wave", paused=matchMedia("(prefers-reduced-motion: reduce)").matches;
      let previous="", activeSpeech=false;
      // Align each phrase to the audio clock. Device voices can also report word
      // boundaries, so they need no microphone or second playback to drive the rig.
      let cues=[], startedAt=0, duration=0, wordAt=-1, wordIndex=0, phraseNumber=0;
      function beginGestures(text, seconds) {
        startedAt=seconds ? audio.currentTime : performance.now()/1000;
        duration=seconds || Math.max(.8,Array.from(text).length/14);
        wordAt=-1;
        cues=[];
        for(const match of text.matchAll(/[^.!?।\n]+[.!?।]*|\n+/gu)){
          const phrase=match[0].trim();
          if(!phrase) continue;
          const start=match.index/text.length, end=(match.index+match[0].length)/text.length;
          const count=Math.max(1,Math.round((end-start)*duration/2.15));
          for(let i=0;i<count;i++){
            const n=phraseNumber++;
            let kind=["present","explain","compare","emphasize"][n%4];
            if(!i && /^(hi|hello|hey|welcome|नमस्ते|வணக்கம்|നമസ്കാരം)(?:[\s,!.'’]|$)/iu.test(phrase)) kind="greet";
            else if(!i && /\b(excellent|well done|great job|correct|congratulations|amazing|nice work)\b/i.test(phrase)) kind="praise";
            else if(i===count-1 && phrase.endsWith("?")) kind="question";
            else if(!i && /\b(first|second|third|finally|step|remember|important)\b/i.test(phrase)) kind="emphasize";
            cues.push({kind,side:n%2 ? -1 : 1,from:start+(end-start)*i/count,to:start+(end-start)*(i+1)/count});
          }
        }
      }
      function speakingPose(now){
        const elapsed=(source ? audio.currentTime : now/1000)-startedAt;
        const progress=activeSpeech && wordAt>=0 ?
          wordIndex+Math.min(.38,(now-wordAt)/1000)/duration : elapsed/duration;
        const cue=cues.find(c=>progress<c.to) || cues.at(-1);
        if(!cue) return null;
        return {kind:cue.kind,side:cue.side,phase:Math.max(0,Math.min(1,(progress-cue.from)/(cue.to-cue.from)))};
      }
      function animate(name,ms){
        motion=name;
        motionUntil=performance.now()+ms;
      }
      const labels={walk:"On the move",think:"Thinking…",listen:"Listening…",speak:"Speaking",ready:"Ready to help",wave:"Hi there!",celebrate:"Nicely done!"};
      function avatarState(now){
        let energy=0;
        if(source && meter){
          meter.getFloatTimeDomainData(samples);
          let sum=0;
          for(const v of samples)sum+=v*v;
          energy=Math.min(1,Math.sqrt(sum/samples.length)*11);
        }else if(activeSpeech) {
          const accent=wordAt>=0 ? Math.exp(-(now-wordAt)/180) : .6;
          energy=(.47+.26*Math.sin(now*.024)+.14*Math.sin(now*.037))*(.68+.48*accent);
        }
        const mode=source||activeSpeech?"speak":busy&&!streamDone||queuePlaying?"think":
          !paused && now<motionUntil?motion:listening?"listen":"ready";
        if(previous!==mode){
          previous=mode;
          mood.textContent=labels[mode];
          stage.dataset.mode=mode;
        }
        const step=mode==="walk"?(4600-motionUntil+now)/4600:0;
        return {mode,energy,paused,cue:mode==="speak"?speakingPose(now):null,
          direction:Math.cos(step*2*Math.PI),travel:Math.sin(step*2*Math.PI)};
      }
      function motionControls(){
        $("#motion").textContent=paused?"Play":"Pause";
        $("#motion").setAttribute("aria-pressed",String(paused));
        $("#walk").disabled=paused;
      }
      motionControls();
      $("#motion").onclick=()=>{paused=!paused;motionControls();};
      $("#stageButton").onclick=()=>animate("wave",1900);
      $("#walk").onclick=()=>animate("walk",4600);
      launch.onpointerenter=()=>animate("wave",1550);
      import(kyroAsset("/static/js/kyro-avatar.js?v=4")).then(mod=>mod.mountAvatar(stage,avatarState,life.signal)).catch(err=>{
        if(life.signal.aborted)return;
        this.dataset.noModel="true";
        document.querySelector("kyro-hero")?.setAttribute("hidden","");
        $("#actions").hidden=true;
        $("#stageButton").disabled=true;
        console.warn("Kyro 3D unavailable",err.message);
      });
      this.disposeModel=()=>life.abort();
      let speechQueue = [], queuePlaying = false, streamDone = true, activeItem, releasePlayback; 
      function unlock(){
        try {
          audio ||= new AudioContext();
          if(audio.state!=="running") audio.resume().catch(()=>{});
        } catch { /* Browser synthesis is also available without Web Audio. */ }
      }
      const resumeMicIfDesired = () => {
        if (document.hidden || !micDesired || !rec || listening || speaking || busy || !this.isConnected) return;
        try {
          rec.start();
          listening = true;
          $("#mic").textContent = "Stop";
          $("#mic").setAttribute("aria-pressed", "true");
          status.textContent = "Listening…";
          updateBadge();
        } catch (error) {
          if(error.name==="InvalidStateError") return; // The previous recognition is ending.
          stopMic();
          status.textContent="Voice input unavailable. Try Mic again or type a message.";
        }
      };
      const stopReading=()=>{
        playback++;
        activeSpeech=false;
        cues=[];
        speechQueue.forEach(item => item.abort?.abort());
        speechQueue = [];
        queuePlaying = false;
        speaking = false;
        activeItem?.abort.abort();
        activeItem=null;
        releasePlayback?.();
        releasePlayback=null;
        clearTimeout(watchdog);
        if(source){source.onended=null;try{source.stop();}catch{}source=null;}
        synth?.cancel();
        utterance=null;
        $("#stop").hidden=true;
        updateBadge();
      };
      $("#stop").onclick=()=>{stopReading(); resumeMicIfDesired();};
      $("#quiet").onclick=$("#stop").onclick;
      if (synth) {
        synth.getVoices();
        synth.onvoiceschanged = () => synth.getVoices();
      }
      function pickVoice(text) {
        if (!synth) return null;
        const lang = /[\u0900-\u097f]/.test(text) ? "hi" : /[\u0b80-\u0bff]/.test(text) ? "ta" : /[\u0d00-\u0d7f]/.test(text) ? "ml" : "en";
        const voices = synth.getVoices().filter(v => v.lang.toLowerCase().startsWith(lang));
        return voices.find(v => /Natural|Online/i.test(v.name) && /Neerja|Jenny|Aria|Sonia|Ava|Swara/i.test(v.name)) ||
          voices.find(v => /Neerja|Jenny|Aria|Sonia/i.test(v.name)) ||
          voices.find(v => /Zira|Samantha|Google US English/i.test(v.name)) ||
          voices[0] || null;
      }
      function prefetchSentence(text, id) {
        const abort = new AbortController();
        const item = { text, id, abort, bufferPromise: null };
        if (audio) {
          item.bufferPromise = (async () => {
            const timeout = setTimeout(() => abort.abort(), 5500);
            try {
              const greeting=text==="Hi, I'm Kyro. What would you like to learn today?";
              const res = greeting ? await fetch(kyroAsset("/static/audio/kyro-welcome.mp3"),{signal:abort.signal,cache:"force-cache"}) : await fetch(kyroApi("/api/kyro/" + role + "/speech"), {
                method: "POST",
                credentials: kyroCreds(),
                signal: abort.signal,
                headers: { "Content-Type": "application/json", "X-Kyro": "1" },
                body: JSON.stringify({ text, account: thisAccount(), stream_chunk: true })
              });
              if (!res.ok) throw Error("Speech unavailable");
              const arr = await res.arrayBuffer();
              return await audio.decodeAudioData(arr);
            } finally {
              clearTimeout(timeout);
            }
          })().catch(()=>null);
        }
        return item;
      }
      async function drainSpeechQueue(id) {
        if (queuePlaying || id !== playback) return;
        queuePlaying = true;
        speaking = true;
        if (listening && rec) { try { rec.abort(); } catch {} listening = false; }
        const stop = $("#stop");
        stop.hidden = false;
        stop.textContent = "Stop";
        updateBadge();
        while (speechQueue.length && id === playback) {
          const item = activeItem = speechQueue.shift();
          let playedNeural = false;
          if (item.bufferPromise && audio) {
            try {
              if (audio.state !== "running") audio.resume().catch(() => {});
              const buffer = await item.bufferPromise;
              if (id !== playback) break;
              if (buffer && audio.state === "running") {
                await new Promise((resolve) => {
                  releasePlayback=resolve;
                  source = audio.createBufferSource();
                  source.buffer = buffer;
                  if(!meter){
                    meter=audio.createAnalyser();
                    meter.fftSize=samples.length;
                    meter.connect(audio.destination);
                  }
                  source.connect(meter);
                  source.onended = () => { if(id===playback) source=null; resolve(); };
                  beginGestures(item.text,buffer.duration);
                  source.start();
                });
                playedNeural = true;
              }
            } catch {
              if (id !== playback) break;
            }
          }
          if (!playedNeural && id === playback) {
            const chunks=item.text.match(/.{1,170}(?:\s|$)|.{1,170}/gu)||[];
            for (const chunk of chunks) {
              if (id!==playback) break;
              if (!synth || !await speakDeviceChunk(chunk,id).catch(()=>false)) {
                if(id===playback) {
                  stopReading();
                  status.textContent="Audio couldn't play. Check site sound permissions and tap Read aloud.";
                }
                return;
              }
            }
          }
          if(id===playback){activeItem=null;releasePlayback=null;}
        }
        if (id === playback) {
          queuePlaying = false;
          if (streamDone) {
            speaking = false;
            stop.hidden = true;
            updateBadge();
            resumeMicIfDesired();
          }
        }
      }
      function speakDeviceChunk(text, id) {
        return new Promise((resolve) => {
          if (!synth || id !== playback) return resolve();
          synth.resume();
          const lang = /[\u0900-\u097f]/.test(text) ? "hi" : /[\u0b80-\u0bff]/.test(text) ? "ta" : /[\u0d00-\u0d7f]/.test(text) ? "ml" : "en";
          const selected = pickVoice(text);
          const temp = document.createElement("div");
          format(temp, text);
          const clean = (temp.textContent || text).replace(/[*`#]/g, "").trim();
          if (!clean) return resolve(true);
          utterance = new SpeechSynthesisUtterance(clean);
          if (selected) utterance.voice = selected;
          utterance.lang = selected?.lang || lang;
          utterance.rate = 1;
          utterance.pitch = 1;
          const current=utterance;
          releasePlayback=resolve;
          function finish(ok) {
            if(id!==playback || utterance!==current) return;
            clearTimeout(watchdog);
            activeSpeech=false;
            utterance=null;
            resolve(ok);
          }
          watchdog=setTimeout(()=>finish(false),5000);
          current.onstart=()=>{
            if(current!==utterance) return;
            beginGestures(clean);
            activeSpeech=true;
            clearTimeout(watchdog);
            watchdog=setTimeout(()=>finish(false),25000);
          };
          current.onboundary=event=>{
            if(current!==utterance || event.name!=="word") return;
            wordAt=performance.now();
            wordIndex=event.charIndex/clean.length;
          };
          current.onend=()=>finish(true);
          current.onerror=()=>finish(false);
          synth.speak(current);
        });
      }
      function enqueueSpeech(text) {
        if(!text.trim() || !thisWidget.isConnected) return;
        unlock();
        speechQueue.push(prefetchSentence(text,playback));
        drainSpeechQueue(playback);
      }
      const thisWidget=this;
      function speak(text) {
        stopReading();
        streamDone=true;
        enqueueSpeech(text);
      }
      const thisAccount=()=>this.getAttribute("account") || state.account;
      const request = async (op, data={}) => {
        if (busy) return;
        busy=true;
        $("#send").disabled=true;
        if(op==="ask") {
          tab="Chat"; render();
          add(main,"article",data.text).className="user";
          main.scrollTop=main.scrollHeight;
          status.textContent="Kyro is thinking…";
        }
        try {
          const account=thisAccount();
          const res=await fetch(kyroApi("/api/kyro/"+role),{method:"POST",credentials:kyroCreds(),headers:{"Content-Type":"application/json","X-Kyro":"1"},body:JSON.stringify({op,account,...data})});
          if (!this.isConnected) return;
          if (res.status===401 || res.status===409) {
            this.stop(); clearInterval(this.timer);
            state={chat:[],plans:[],items:[]};
            main.replaceChildren();
            panel.hidden=launch.hidden=$("#peek").hidden=true;
            if(res.status===409) location.reload();
            return;
          }
          if (!res.ok) {
            console.warn("Kyro request failed", op, res.status, "/api/kyro/" + role);
            throw Error(
              res.status===429 ? "Please wait a minute." :
              res.status===403 ? "Kyro request was blocked. Refresh the page and try again." :
              res.status===404 ? "Kyro endpoint not found. Restart the backend server." :
              res.status===503 ? "Kyro AI service is unavailable. Check GROQ_API_KEY and try again." :
              "Kyro is unavailable. Try again."
            );
          }
          const next=await res.json();
          const unchanged=op==="state" && JSON.stringify(state.chat)===JSON.stringify(next.chat) && JSON.stringify(state.profile)===JSON.stringify(next.profile);
          if (!this.isConnected) return;
          if(!state.account && next.account) {
            state=next;
            readMicPreference();
          } else state=next;
          if(op==="done" || op==="save")animate("celebrate",1800);
          if(role==="student"){
            $("#focus").hidden=false;
            $("#focus").textContent="Study focus · "+(subject(state.profile)||"Choose subject")+" ✎";
          }
          if (op==="save") tab="Plans";
          status.textContent="";
          const first=state.items[0]?.[0] || state.plans[0]?.body;
          launch.hidden=!panel.hidden;
          updateBadge();
          if (panel.hidden && !speaking && !micDesired && first && first!==lastReminder) {
            lastReminder=first;
            $("#peek").textContent=first.slice(0,90);
            $("#peek").hidden=false;
            setTimeout(()=>$("#peek").hidden=true,8000);
          }
          if (op!=="state" || (!panel.hidden && (tab!=="Chat" || !unchanged))) render();
          if (op==="ask" && voice) speak(state.chat.at(-1).content);
          if (state.target && !panel.hidden) kyroGo(state.target);
        } catch(e) {
          status.textContent=e.message;
          if (op==="ask") input.value=data.text;
        } finally {busy=false; $("#send").disabled=false; resumeMicIfDesired();}
      };
      const ask = async (text) => {
        if (busy || !text.trim()) return;
        const cleanText = text.trim();
        stopReading();
        if (voice) unlock();
        if (listening && rec) { try { rec.abort(); } catch {} listening = false; }
        input.value = "";
        busy = true;
        $("#send").disabled = true;
        streamDone = false;
        updateBadge();
        const turn=playback;
        let spokenStart=false, remaining="", completed=false, paint=0;
        function flushSpeech(final=false) {
          if(!voice || turn!==playback || !remaining.trim()) return;
          if(final || (!spokenStart && remaining.length>=25) || remaining.length>=420) {
            enqueueSpeech(remaining.trim());
            spokenStart=true;
            remaining="";
          }
        }
        tab = "Chat";
        render();
        add(main, "article", cleanText).className = "user";
        const assistantCard = add(main, "article", "");
        assistantCard.className = "answer";
        const traceBox = document.createElement("details");
        traceBox.className = "agent-trace";
        traceBox.open = true;
        traceBox.hidden = true;
        const traceSummary = document.createElement("summary");
        const pulseDot = document.createElement("span");
        pulseDot.className = "ag-pulse";
        const traceTitle = document.createElement("span");
        traceTitle.textContent = "Coordinating Kyro Agents…";
        traceSummary.append(pulseDot, traceTitle);
        const traceList = document.createElement("div");
        traceList.className = "ag-list";
        traceBox.append(traceSummary, traceList);
        const excuseBox = document.createElement("p");
        excuseBox.className = "excuse-line";
        excuseBox.hidden = true;
        const answerBody = document.createElement("div");
        assistantCard.append(traceBox, excuseBox, answerBody);
        main.scrollTop = main.scrollHeight;
        status.textContent = "";
        let liveAnswer = "";
        const agentNodes = new Map();
        const savedTraces = [];
        try {
          const account = thisAccount();
          const res = await fetch(kyroApi("/api/kyro/" + role + "/ask-stream"), {
            method: "POST",
            credentials: kyroCreds(),
            headers: { "Content-Type": "application/json", "X-Kyro": "1" },
            body: JSON.stringify({ text: cleanText, voice, account })
          });
          if (!this.isConnected) return;
          if (res.status === 401 || res.status === 409) {
            this.stop(); clearInterval(this.timer);
            state = { chat: [], plans: [], items: [] };
            main.replaceChildren();
            panel.hidden = launch.hidden = $("#peek").hidden = true;
            if (res.status === 409) location.reload();
            return;
          }
          if (!res.ok || !res.body) {
            console.warn("Kyro stream failed", res.status, "/api/kyro/" + role + "/ask-stream");
            throw Error(
              res.status === 429 ? "Please wait a minute." :
              res.status === 403 ? "Kyro request was blocked. Refresh the page and try again." :
              res.status === 404 ? "Kyro endpoint not found. Restart the backend server." :
              res.status === 503 ? "Kyro AI service is unavailable. Check GROQ_API_KEY and try again." :
              "Kyro is unavailable. Try again."
            );
          }
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buf = "";
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            let idx;
            while ((idx = buf.indexOf("\n")) >= 0) {
              const line = buf.slice(0, idx).trim();
              buf = buf.slice(idx + 1);
              if (!line) continue;
              let ev;
              try { ev = JSON.parse(line); } catch { continue; }
              if (ev.type === "agent_start") {
                traceBox.hidden = false;
                traceTitle.textContent = ev.label + " is working…";
                const row = document.createElement("div");
                row.className = "ag-step";
                const spin = document.createElement("span");
                spin.className = "ag-spin";
                const info = document.createElement("div");
                const nm = document.createElement("span");
                nm.className = "ag-name";
                nm.textContent = ev.label;
                const desc = document.createElement("span");
                desc.className = "ag-desc ag-shimmer";
                desc.textContent = ev.detail || "Working…";
                info.append(nm, desc);
                row.append(spin, info);
                traceList.append(row);
                agentNodes.set(ev.agent, { row, spin, desc, label: ev.label });
                main.scrollTop = main.scrollHeight;
              } else if (ev.type === "agent_done") {
                const entry = agentNodes.get(ev.agent);
                if (entry) {
                  entry.spin.className = "ag-ok";
                  entry.spin.textContent = "✓";
                  entry.desc.className = "ag-desc";
                  entry.desc.textContent = ev.summary || "Done";
                }
                savedTraces.push({ label: ev.label, summary: ev.summary || "Done" });
              } else if (ev.type === "excuse" && ev.text) {
                excuseBox.hidden = false;
                excuseBox.textContent = ev.text;

                main.scrollTop = main.scrollHeight;
              } else if (ev.type === "token" && ev.delta) {
                liveAnswer += ev.delta;
                if(!paint) paint=requestAnimationFrame(()=>{
                  paint=0;
                  answerBody.replaceChildren();
                  format(answerBody, liveAnswer);
                  main.scrollTop=main.scrollHeight;
                });
              } else if (ev.type === "sentence" && ev.text && voice) {
                remaining+=ev.text+" ";
                flushSpeech();
              } else if (ev.type === "done" && ev.state) {
                completed=true;
                cancelAnimationFrame(paint);
                flushSpeech(true);
                pulseDot.classList.add("done");
                traceTitle.textContent = `Kyro Agents · ${savedTraces.length} step${savedTraces.length === 1 ? "" : "s"} completed`;
                traceBox.open = false;
                state = ev.state;
                status.textContent = "";
                const preservedTrace = savedTraces.length ? traceBox.cloneNode(true) : null;
                render();
                if (preservedTrace) {
                  const lastCard = main.querySelector("article.answer:last-of-type");
                  if (lastCard) lastCard.prepend(preservedTrace);
                }
                if (state.target) kyroGo(state.target);
              } else if (ev.type === "error") {
                throw Error(ev.detail || "Kyro is unavailable.");
              }
            }
          }
          if(!completed) throw Error("Connection interrupted. Please retry.");
        } catch (e) {
          cancelAnimationFrame(paint);
          if(turn===playback) stopReading();
          status.textContent = e.message;
          input.value = cleanText;
        } finally {
          streamDone = true;
          busy = false;
          $("#send").disabled = false;
          if (!queuePlaying) {
            speaking = false;
            $("#stop").hidden = true;
            updateBadge();
            resumeMicIfDesired();
          }
        }
      }
      this.open=(target="Chat")=>{
        tab=target;
        panel.hidden=false;launch.hidden=$("#peek").hidden=true;
        $("#stageButton").append(stage);
        updateBadge();
        if(!speaking && !listening) animate("wave",1800);
        if(streamDone) render();
        if(status.textContent && !busy && !listening && !speaking) request("state");
        if(tab==="Chat" && autoMic) startMic();
      };
      launch.onclick=()=>this.open();
      $("#peek").onclick=()=>this.open(state.items.length?"Today":"Plans");
      $("#close").onclick=()=>{
        panel.hidden=true;
        launch.hidden=false;
        launch.prepend(stage);
        updateBadge();
        launch.focus({preventScroll:true});
      };
        const clickLink = e => {
          const a = e.target.closest?.("a[href]");
          if (!a || typeof window.__KYRO_NAVIGATE__ !== "function") return;
          const href = a.getAttribute("href") || "";
          if (/^\/(?!\/)/.test(href) && !a.hasAttribute("data-no-spa")) {
            e.preventDefault();
            window.__KYRO_NAVIGATE__(href);
          }
        };
        main.addEventListener("click", clickLink, { signal: life.signal });
      for(const btn of root.querySelectorAll("nav button")) btn.onclick=()=>{tab=btn.textContent;render();if(tab==="Chat" && autoMic) startMic();};
      $("form").onsubmit=e=>{e.preventDefault();ask(input.value);};
      const toggleVoice=on=>{
        voice=on;
        $("#voice").textContent=on?"Voice on":"Voice off";
        $("#voice").setAttribute("aria-pressed",on);
        if (!on) stopReading();
        updateBadge();
      };
      $("#voice").title="Neerja · Microsoft neural voice with device voice as backup";
      $("#voice").onclick=()=>{
        voiceChosen=true;
        toggleVoice(!voice);
        if(voice && !listening && !busy) speak("Hi, I'm Kyro. What would you like to learn today?");
      };
      const Recognition=window.SpeechRecognition || window.webkitSpeechRecognition;
      const rec=Recognition && new Recognition();
      if (rec) {
        rec.lang=navigator.language;
        rec.interimResults=false;
        rec.onresult=e=>{
          const transcript = e.results?.[0]?.[0]?.transcript || "";
          if(micDesired && this.isConnected && !document.hidden && transcript.trim()) ask(transcript);
        };
        rec.onerror=e=>{
          if(e.error==="not-allowed" || e.error==="service-not-allowed"){
            micDesired=false;
            rememberMic(false);
            status.textContent="Microphone blocked. Allow access in browser settings or type here.";
          } else if(e.error!=="aborted" && e.error!=="no-speech"){
            micDesired=false;
            status.textContent="Voice input failed. Check microphone access.";
          }
        };
        rec.onend=()=>{
          listening=false;
          if(micDesired && !speaking && !busy && this.isConnected){
            setTimeout(resumeMicIfDesired, 150);
          } else {
            $("#mic").textContent=micDesired?"Stop":"Mic";
            $("#mic").setAttribute("aria-pressed", String(micDesired));
            if(status.textContent==="Listening…") status.textContent="";
            updateBadge();
          }
        };
      }
      function stopMic(){
        micDesired=false;
        if(listening) try{rec.abort();}catch{}
        listening=false;
        $("#mic").textContent="Mic";
        $("#mic").setAttribute("aria-pressed","false");
        if(status.textContent==="Listening…") status.textContent="";
        updateBadge();
      }
      const startMic=()=>{
        if(micDesired || listening || document.hidden) return;
        if(!rec) {status.textContent="Voice input needs a supported browser such as Chrome.";return;}
        unlock();
        if(!voiceChosen) toggleVoice(true);
        micDesired=true;
        updateBadge();
        resumeMicIfDesired();
      };
      const disableMic=()=>{rememberMic(false);stopMic();};
      $("#endMic").onclick=disableMic;
      $("#mic").title="Voice input stays on when minimized. Use Stop to turn it off.";
      $("#mic").onclick=()=>{
        if(micDesired || listening) return disableMic();
        rememberMic(true);
        startMic();
      };
      document.addEventListener("visibilitychange",()=>{
        if(document.hidden && micDesired) stopMic();
      },{signal:life.signal});
      this.stop=()=>{stopMic();stopReading();};
      this.disposeAudio=()=>audio?.close().catch(()=>{});
      request("state");
      this.timer=setInterval(()=>{if(!document.hidden) request("state");},120000);
    }
    disconnectedCallback(){clearInterval(this.timer);this.stop?.();this.disposeAudio?.();this.disposeModel?.();}
  }
  customElements.define("kyro-assistant",Kyro);
})();
