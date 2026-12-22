/**
 * Full-screen whiteboard for one board (Excalidraw, MIT licence: free for commercial use).
 * Lazy-loaded (see App.jsx) so the rest of the Studio stays fast.
 *
 * Saving: changes are saved to the teacher's account ~1.5 s after they stop drawing.
 * A copy is also kept in this browser, so nothing is lost if the internet drops;
 * it is sent to the account as soon as the connection is back.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Excalidraw, serializeAsJSON, exportToBlob, hashElementsVersion, MainMenu } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { ArrowLeft, Download, Maximize, Minimize, Check, CloudOff, LoaderCircle, Sun, Moon } from "lucide-react";
import { useApp } from "../context/AppContext";
import { api } from "../services/api";
import { EmptyState, Spinner } from "../components/ui/index";

const DRAFT = (id) => `tarvyx_board_draft_${id}`;
const SAVE_DELAY = 1500;

function readDraft(id) {
  try {
    const raw = localStorage.getItem(DRAFT(id));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function writeDraft(id, scene) {
  try {
    localStorage.setItem(DRAFT(id), JSON.stringify({ at: Date.now(), scene }));
  } catch {
    /* storage full: the server copy is still the main one */
  }
}
function clearDraft(id) {
  try {
    localStorage.removeItem(DRAFT(id));
  } catch {
    /* ignore */
  }
}

export default function BoardEditor() {
  const { boardId } = useParams();
  const { theme, classById, notify } = useApp();
  const [board, setBoard] = useState(null);
  const [initial, setInitial] = useState(null);
  const [state, setState] = useState("loading"); // loading | ready | missing | error
  const [name, setName] = useState("");
  const [save, setSave] = useState("saved"); // saved | pending | saving | offline
  const [fullscreen, setFullscreen] = useState(false);
  // The board has its own light/dark setting (saved with the board), separate from the app's.
  const [boardTheme, setBoardTheme] = useState(theme);
  const apiRef = useRef(null);
  const wrapRef = useRef(null);
  const lastHash = useRef(null);
  const timer = useRef(null);
  const latest = useRef(null);
  const saving = useRef(false);

  // Load the board (and any newer unsaved copy kept in this browser).
  useEffect(() => {
    let alive = true;
    setState("loading");
    api
      .getBoard(boardId)
      .then((b) => {
        if (!alive) return;
        let sceneText = b.scene;
        const draft = readDraft(boardId);
        const serverAt = b.updatedAt ? new Date(b.updatedAt.replace(" ", "T") + "Z").getTime() : 0;
        if (draft && draft.at > serverAt) {
          sceneText = draft.scene;
          setSave("pending");
          latest.current = draft.scene;
        }
        let scene: any = {};
        try {
          scene = sceneText ? JSON.parse(sceneText) : {};
        } catch {
          scene = {};
        }
        setBoard(b);
        setName(b.name);
        const bt = b.theme === "light" || b.theme === "dark" ? b.theme : theme;
        setBoardTheme(bt);
        setInitial({
          elements: scene.elements ?? [],
          files: scene.files ?? {},
          appState: { ...(scene.appState ?? {}), theme: b.theme === "light" || b.theme === "dark" ? b.theme : theme },
          scrollToContent: true,
        });
        setState("ready");
      })
      .catch((e) => alive && setState(e.status === 404 ? "missing" : "error"));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId]);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (!latest.current || saving.current) return;
    const scene = latest.current;
    saving.current = true;
    setSave("saving");
    try {
      await api.updateBoard(boardId, { scene });
      if (latest.current === scene) {
        latest.current = null;
        clearDraft(boardId);
        setSave("saved");
      } else {
        setSave("pending");
      }
    } catch (e) {
      setSave("offline");
      if (e.status === 413) notify(e.message, "danger");
    } finally {
      saving.current = false;
      if (latest.current) timer.current = setTimeout(flush, SAVE_DELAY * 2);
    }
  }, [boardId, notify]);

  const onChange = useCallback(
    (elements, appState, files) => {
      const hash = `${hashElementsVersion(elements)}:${Object.keys(files || {}).length}`;
      if (lastHash.current === null) {
        lastHash.current = hash; // first render, nothing changed yet
        return;
      }
      if (hash === lastHash.current) return;
      lastHash.current = hash;
      const scene = serializeAsJSON(elements, appState, files, "database");
      latest.current = scene;
      writeDraft(boardId, scene);
      setSave("pending");
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, SAVE_DELAY);
    },
    [boardId, flush]
  );

  // Save before leaving the page / when the connection comes back.
  useEffect(() => {
    const online = () => latest.current && flush();
    const hide = () => document.visibilityState === "hidden" && latest.current && flush();
    const unload = (e) => {
      if (latest.current) {
        flush();
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("beforeunload", unload);
      if (latest.current) flush();
    };
  }, [flush]);

  useEffect(() => {
    const h = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);

  if (state === "loading") return <Spinner label="Opening the board…" />;
  if (state !== "ready") {
    return (
      <div className="page">
        <EmptyState
          title={state === "missing" ? "Board not found" : "Couldn't open this board"}
          text={state === "missing" ? "It may have been deleted." : "Check your internet connection and try again."}
          action={<Link to="/teacher/studio/boards" className="btn btn-primary">All boards</Link>}
        />
      </div>
    );
  }

  const cls = classById(board.classId);

  const toggleBoardTheme = async () => {
    const next = boardTheme === "dark" ? "light" : "dark";
    setBoardTheme(next);
    try {
      await api.updateBoard(board.id, { theme: next });
    } catch {
      /* the switch still works on this device; it is saved with the next change */
    }
  };

  const saveName = async () => {
    const clean = name.trim() || "Untitled board";
    setName(clean);
    if (clean === board.name) return;
    try {
      setBoard(await api.updateBoard(board.id, { name: clean }));
    } catch (e) {
      notify(e.message, "danger");
    }
  };

  const exportPng = async () => {
    const ex = apiRef.current;
    if (!ex) return;
    const elements = ex.getSceneElements();
    if (!elements.length) return notify("The board is empty: draw something first", "warning");
    try {
      const blob = await exportToBlob({ elements, appState: { ...ex.getAppState(), exportBackground: true, exportWithDarkMode: boardTheme === "dark" }, files: ex.getFiles(), mimeType: "image/png", exportPadding: 24 });
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${name || "board"}.png` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) {
      notify("Export failed: " + e.message, "danger");
    }
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else wrapRef.current?.requestFullscreen?.().catch(() => notify("Full screen isn't available on this device", "warning"));
  };

  const saveLabel = {
    saved: <><Check size={14} /> Saved</>,
    pending: <><LoaderCircle size={14} /> Unsaved changes</>,
    saving: <><LoaderCircle size={14} className="spin" /> Saving…</>,
    offline: <><CloudOff size={14} /> Offline: kept on this device</>,
  }[save];

  return (
    <div className={`board-page theme-${boardTheme}`} data-theme={boardTheme} ref={wrapRef}>
      <div className="board-bar">
        <Link to="/teacher/studio/boards" className="icon-btn" aria-label="Back to boards" onClick={() => latest.current && flush()}><ArrowLeft size={18} /></Link>
        <input
          className="board-name"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          onBlur={saveName}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          aria-label="Board name"
        />
        {cls && <span className="chip hide-sm" style={{ background: cls.color }}>{cls.name}</span>}
        <button className={`save-state small ${save}`} onClick={() => latest.current && flush()} title={save === "offline" ? "Tap to try saving again" : undefined}>
          {saveLabel}
        </button>
        <div className="toolbar-spacer" />
        <button
          className="btn btn-ghost btn-sm board-theme-btn"
          onClick={toggleBoardTheme}
          aria-label={boardTheme === "dark" ? "Switch the board to light" : "Switch the board to dark"}
          title="Board colours: dark or light (saved with this board)"
        >
          {boardTheme === "dark" ? <><Sun size={15} /> <span className="hide-sm">Light board</span></> : <><Moon size={15} /> <span className="hide-sm">Dark board</span></>}
        </button>
        <button className="btn btn-ghost btn-sm" onClick={exportPng} aria-label="Export as PNG"><Download size={15} /> <span className="hide-sm">Export PNG</span></button>
        <button className="btn btn-primary btn-sm" onClick={toggleFullscreen}>
          {fullscreen ? <><Minimize size={15} /> <span className="hide-sm">Exit</span></> : <><Maximize size={15} /> <span className="hide-sm">Present</span></>}
        </button>
      </div>
      <div className="board-canvas">
        <Excalidraw
          excalidrawAPI={(a) => {
            apiRef.current = a;
          }}
          initialData={initial}
          onChange={onChange}
          theme={boardTheme}
          name={name}
          UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, saveAsImage: true, toggleTheme: false } }}
        >
          <MainMenu>
            <MainMenu.DefaultItems.SaveAsImage />
            <MainMenu.DefaultItems.ClearCanvas />
            <MainMenu.DefaultItems.ChangeCanvasBackground />
            <MainMenu.DefaultItems.Help />
          </MainMenu>
        </Excalidraw>
      </div>
    </div>
  );
}
