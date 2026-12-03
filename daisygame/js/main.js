function OnDraw() {
  gameEngine.increaseTick();
  drawEngine.OnDraw();
  // 배경 음악을 게임 상태에 맞춘다(플레이 중에만 흐르고, 멈춤이면 그 자리에서 멈춘다).
  Sfx.sync(daisyGame);
  //updateResolution();
  setTimeout(OnDraw, 30);
}

// 누르면 '딸깍' 소리가 나는 화면 단추의 코드들(꽃을 돌리는 KEY_0..6 은 게임이 따로 소리를 낸다).
const UI_CLICK_CODES = new Set([
  P_KEY, ENTER_KEY, S_KEY, M_KEY, 27, 37, 39, 65, 69, 90,
  MODE_ARCADE_KEY, MODE_PUZZLE_KEY, MODE_ENDLESS_KEY, MENU_KEY,
  NAV_PREV_KEY, NAV_NEXT_KEY, NEXT_LEVEL_KEY, LEVEL_SELECT_KEY,
]);

function processKeyEvent(code) {
  printf("[Main] processKeyEvent: ", code);
  // 모든 입력이 이 함수로 모이므로 여기서 소리 장치를 연다(브라우저는 사용자 입력 안에서만 허락한다).
  Sfx.unlock();
  // 소리를 켜는 M 키는 켠 뒤에, 끄는 M 키는 끄기 전에 소리가 나도록 토글 전후를 모두 본다.
  if ((UI_CLICK_CODES.has(code) || (code > 1000 && code <= 1100)) &&
      (daisyGame.isPlayMusic() || code === M_KEY)) {
    Sfx.play("click");
  }
  // Level-grid taps are encoded as 1000 + level (1..100). Decode and play.
  if (code > 1000 && code <= 1100) {
    daisyGame.selectAndPlayLevel(code - 1000);
    return;
  }
  switch (code) {
    case P_KEY:
      printf("[Main] processKeyEvent: ", "Pause");
      gameEngine.pause();
      break;
    case ENTER_KEY:
    case S_KEY:
      // Context-sensitive Start/Confirm:
      //   PAUSE  -> resume
      //   LEVEL_SELECT -> play the highlighted puzzle level
      //   GAME_OVER (puzzle) -> retry the same level
      //   IDLE / other -> default to Endless
      if (daisyGame.isPauseState()) {
        gameEngine.start();
      } else if (daisyGame.isLevelSelectState()) {
        daisyGame.levelSelectPlay();
      } else if (daisyGame.isGameOverState() && daisyGame.mode() === MODE_PUZZLE) {
        gameEngine.retryPuzzleLevel();
      } else {
        gameEngine.start(MODE_ENDLESS);
      }
      break;
    case 65: // 'A'
    case MODE_ARCADE_KEY:
      gameEngine.start(MODE_ARCADE);
      break;
    case 90: // 'Z' (P is taken by Pause)
    case MODE_PUZZLE_KEY:
      gameEngine.start(MODE_PUZZLE);
      break;
    case 69: // 'E'
    case MODE_ENDLESS_KEY:
      gameEngine.start(MODE_ENDLESS);
      break;
    case 37: // ArrowLeft
    case NAV_PREV_KEY:
      daisyGame.levelSelectPrev();
      break;
    case 39: // ArrowRight
    case NAV_NEXT_KEY:
      daisyGame.levelSelectNext();
      break;
    case NEXT_LEVEL_KEY:
      gameEngine.nextPuzzleLevel();
      break;
    case LEVEL_SELECT_KEY:
      // Reachable from PAUSE and from the puzzle GAME_OVER screen.
      if (daisyGame.isPauseState() || daisyGame.isGameOverState()) {
        gameEngine.gotoLevelSelect();
      }
      break;
    case KEY_0:
      gameEngine.press(0);
      break;
    case KEY_1:
      gameEngine.press(1);
      break;
    case KEY_2:
      gameEngine.press(2);
      break;
    case KEY_3:
      gameEngine.press(3);
      break;
    case KEY_4:
      gameEngine.press(4);
      break;
    case KEY_5:
      gameEngine.press(5);
      break;
    case KEY_6:
      gameEngine.press(6);
      break;
    case M_KEY:
      gameEngine.togglePlayMusic();
      break;
    case 27: // Escape
    case MENU_KEY:
      // Reachable from PAUSE (overlay), LEVEL_SELECT (Main Menu button on the
      // puzzle grid), and GAME_OVER (Main Menu button on the puzzle
      // cleared/failed screen). All paths drop back to the IDLE mode-pick
      // screen via gameEngine.gotoMenu().
      if (daisyGame.isPauseState() || daisyGame.isLevelSelectState() || daisyGame.isGameOverState()) {
        gameEngine.gotoMenu();
      }
      break;
    default:
      break;
  }
}

function KeyPressEvent(e) {
  processKeyEvent(e.keyCode);
}

function getMousePosition(event) {
  let mx = event.pageX - canvas.offsetLeft;
  let my = event.pageY - canvas.offsetTop;
  return { x: mx, y: my };
}

function getTouchPosition(event) {
  let mx = event.changedTouches[0].pageX - canvas.offsetLeft;
  let my = event.changedTouches[0].pageY - canvas.offsetTop;
  return { x: mx, y: my };
}

function processMouseEvent(x, y) {
  let code = drawEngine.getEventCode(x, y);
  printf("[Main] processMouseEvent: ", "(" + x + ", " + y + ") -> " + code);
  processKeyEvent(code);
}

function processTouchEvent(x, y) {
  let code = drawEngine.getEventCode(x, y);
  printf("[Main] processTouchEvent: ", "(" + x + ", " + y + ") -> " + code);
  processKeyEvent(code);
}

function mouseListener(event) {
  switch (event.type) {
    case "mousedown":
      break;
    case "mousemove":
      break;
    case "mouseup":
      if (!isMobile) {
        let pos = getMousePosition(event)
        processMouseEvent(pos.x, pos.y);
      }
      break;
    case "mouseout":
      break;
  }
}

function touchListener(event) {
  switch (event.type) {
    case "touchstart":
      // Suppresses the synthetic mousedown/mouseup the browser would otherwise
      // emit after the touch sequence — without this, touch-capable desktops
      // (or DevTools touch emulation) get a double tap that rotates 120°.
      event.preventDefault();
      break;
    case "touchend":
      event.preventDefault();
      let pos = getTouchPosition(event);
      processTouchEvent(pos.x, pos.y);
      break;
    case "touchcancel":
      break;
    case "touchmove":
      event.preventDefault();
      break;
  }
}

function saveResumeIfPlaying() {
  // Best-effort autosave. Called from page-lifecycle events and a periodic
  // timer so an in-progress round survives mobile app-switch, tab kill,
  // OS-kill, and battery cutoffs — none of which reliably fire
  // beforeunload alone, especially on iOS Safari and Chrome Android.
  try {
    if (typeof daisyGame !== 'undefined' && daisyGame &&
        (daisyGame.isPlayState() || daisyGame.isPauseState())) {
      scoreDB.setResume(daisyGame.serialize());
    }
  } catch (e) {
    // Swallow — losing one autosave is OK, throwing on unload is not.
  }
}

function InitValue() {
  let imageLoader;
  try {
    imageLoader = new ImageLoader();
    imageLoader.load();
  } catch (e) {
    // Image load failure shouldn't block boot — DrawEngine will still
    // render shapes, and the missing background just looks blank.
    printf("[Main]", "ImageLoader failed: " + e);
    if (!imageLoader) imageLoader = { images: { tiles: new Image(), scene: new Image() } };
  }

  // LocalDB methods are individually try/catch'd; this constructor can't
  // throw. Even so, wrap to keep the boot path single-path-safe.
  try {
    scoreDB = new LocalDB();
  } catch (e) {
    printf("[Main]", "LocalDB ctor failed: " + e);
    scoreDB = {
      getScore() { return 0; },
      setScore() {},
      getResume() { return null; },
      setResume() {},
      clearResume() {},
    };
  }

  daisyGame = new DaisyGame(100, 200, scoreDB.getScore());
  daisyGame.init();
  gameEngine = new GameEngine(daisyGame, scoreDB);
  drawEngine = new DrawEngine(daisyGame, imageLoader);

  // Try to restore an in-progress game. Any failure (storage missing, JSON
  // corruption, schema mismatch) keeps us on the IDLE mode-select screen.
  try {
    const snapshot = scoreDB.getResume();
    if (snapshot && daisyGame.restore(snapshot)) {
      printf("[Main]", "Resumed saved game");
    }
  } catch (e) {
    printf("[Main]", "Resume restore failed: " + e);
  }

  // Save on every meaningful page-lifecycle signal. pagehide is the most
  // reliable on mobile (iOS Safari, Chrome Android); visibilitychange
  // covers app-switch/lock; beforeunload remains for desktop close.
  window.addEventListener('beforeunload', saveResumeIfPlaying);
  window.addEventListener('pagehide', saveResumeIfPlaying);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') saveResumeIfPlaying();
  });
  // Periodic safety net for OS-kill / battery / crash scenarios where
  // none of the lifecycle events fire.
  setInterval(saveResumeIfPlaying, 5000);

  window.onkeydown = KeyPressEvent;

  canvas.addEventListener("mousedown", mouseListener);
  canvas.addEventListener("mousemove", mouseListener);
  canvas.addEventListener("mouseout", mouseListener);
  canvas.addEventListener("mouseup", mouseListener);

  canvas.addEventListener("touchstart", touchListener, { passive: false });
  canvas.addEventListener("touchend", touchListener, { passive: false });
  canvas.addEventListener("touchcancel", touchListener, { passive: false });
  canvas.addEventListener("touchmove", touchListener, { passive: false });

  window.addEventListener('resize', resizeCanvas, false);
}

function updateResolution() {
  if (isMobile) {
    return;
  }

  let log_msg = isMobile ? "[Mobile]" : "[PC] ";
  log_msg += "S: Start / SPACE, J, ↑: Jump / P: Pause / Jump: " + Math.floor(offset);
  //log_msg += "[" + canvas.width + "x" + canvas.height + "] jump: " + Math.floor(offset);
  //printf("[main] bufCtx", log_msg);
  document.getElementById("message").innerHTML = log_msg;
}

function resizeCanvas() {
  canvas = document.getElementById("canvas");

  let height = window.innerHeight;
  let width = window.innerWidth;

  if (height < 200 || width < 300) {
    printf("[main]", "Error: width == 0");
    width = 200;
    height = 300;
  }

  let log_msg = "Width: " + width + " Height: " + height;
  printf("[main] resizeCanvas: ", log_msg);

  DecisionBlockSize(width, height);
}

function InitCanvas() {
  bufCanvas = document.createElement("canvas");
  bufCtx = bufCanvas.getContext("2d");
  resizeCanvas();
  cvs = canvas.getContext("2d");
}

// 기기 픽셀 배율의 상한. 3배 화면까지는 그대로 따라가고, 그보다 촘촘한 화면은 3배로 그린다.
const MAX_PIXEL_RATIO = 3;
// 버퍼 배율(논리 좌표 1 → 버퍼 픽셀)의 상한: 4배면 버퍼가 1600×2400 이다.
// 이보다 크면 프레임마다 채우는 픽셀이 늘어 느려지기만 하고 눈에 보이는 차이는 없다.
const MAX_BUF_SCALE = 4;

// 화면에 보이는 크기(CSS 픽셀)와 그리는 해상도(기기 픽셀)를 따로 정한다.
//   - 보이는 크기: 창에 들어가는 가장 큰 2:3 크기. gBlockSize, gScale 은 CSS 픽셀 기준이라
//     마우스·터치 좌표(CSS 픽셀)를 쓰는 히트 테스트는 그대로다.
//   - 그리는 해상도: 보이는 크기 × devicePixelRatio. 예전에는 400×600 버퍼를 늘려 보여 주고
//     devicePixelRatio 도 쓰지 않아, 배율 3 인 휴대폰에서는 가로 400 픽셀이 1000 픽셀 넘게 늘어나 흐렸다.
// width, height: 쓸 수 있는 창의 크기(CSS 픽셀).
function DecisionBlockSize(width, height) {
  let screenX = Math.floor(width / 41);
  let screenY = Math.floor(height / 61);
  gBlockSize = screenX < screenY ? screenX : screenY;
  gScale = gBlockSize / 10;
  gStartX = 0;

  const ratio = Math.max(1, Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1));
  gBufScale = Math.max(1, Math.min(MAX_BUF_SCALE, gScale * ratio));

  const cssW = gBlockSize * 40;
  const cssH = gBlockSize * 60;
  const pxW = Math.round(gScreenX * gBufScale);
  const pxH = Math.round(gScreenY * gBufScale);

  // 크기를 넣으면 캔버스가 지워지고 변환이 초기화된다: 같은 값이면 건드리지 않는다.
  if (canvas.width !== pxW) canvas.width = pxW;
  if (canvas.height !== pxH) canvas.height = pxH;
  canvas.style.width = cssW + "px";
  canvas.style.height = cssH + "px";
  if (bufCanvas) {
    if (bufCanvas.width !== pxW) bufCanvas.width = pxW;
    if (bufCanvas.height !== pxH) bufCanvas.height = pxH;
  }
  printf("[main] DecisionBlockSize", "scale: " + gScale + ", bufScale: " + gBufScale + ", " + pxW + "x" + pxH);
}

const isMobileOS = () => {
  const ua = navigator.userAgent;
  if (/android/i.test(ua)) {
    return true;
  }
  else if ((/iPad|iPhone|iPod/.test(ua)) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return true;
  }
  return false;
}

const onLoadPage = function onLoadPageFnc() {
  InitCanvas();
  InitValue();
  //setInterval(OnDraw, 20);
  setTimeout(OnDraw, 100);
  isMobile = isMobileOS();
}

window.onload = onLoadPage;
