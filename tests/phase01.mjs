// Observe actual WebView2 worker outputs and Canvas calls. Never supply replay or file bytes.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const [dir, port, pid, stage] = process.argv.slice(2);
const standalone = import.meta.url === pathToFileURL(process.argv[1]).href;
const evidence = [];
function record(id, expected, actual, extra = {}) {
  evidence.push({ id, expected, actual, ...extra });
  writeFileSync(
    join(dir, standalone ? "" : stage, "viewer.json"),
    JSON.stringify(evidence, null, 2),
  );
  assert.deepEqual(actual, expected, id);
}
async function until(check, desc, timeout = 90000) {
  const deadline = Date.now() + timeout;
  do {
    const result = await check();
    if (result) return result;
    await sleep(100);
  } while (Date.now() < deadline);
  throw Error("Timeout waiting for " + desc);
}
const page = await until(async () => {
  try {
    const tabs = await (
      await fetch("http://127.0.0.1:" + port + "/json/list")
    ).json();
    return tabs.find(
      (t) => t.type === "page" && t.url.startsWith("http://127.0.0.1:1420/"),
    );
  } catch {
    return null;
  }
}, "native WebView2");
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.onopen = resolve;
  socket.onerror = reject;
});
let id = 0;
const inflight = new Map();
socket.onmessage = ({ data }) => {
  const msg = JSON.parse(data);
  const callback = inflight.get(msg.id);
  if (callback) {
    inflight.delete(msg.id);
    callback(msg);
  }
};
function call(method, params = {}) {
  return new Promise((resolve, reject) => {
    const seq = ++id;
    const timer = setTimeout(
      () => reject(Error("CDP timeout " + method)),
      30000,
    );
    inflight.set(seq, (msg) => {
      clearTimeout(timer);
      if (msg.error) reject(Error(msg.error.message));
      else resolve(msg.result);
    });
    socket.send(JSON.stringify({ method, params, id: seq }));
  });
}
async function evaluate(expression) {
  const response = await call("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (response.exceptionDetails)
    throw Error(
      response.exceptionDetails.exception?.description ??
        response.exceptionDetails.text,
    );
  return response.result.value;
}
const waitFor = (expression) => until(() => evaluate(expression), expression);
const click = (selector) =>
  evaluate("document.querySelector(" + JSON.stringify(selector) + ").click()");
const button = (name) => click('[aria-label="' + name + '"]');
async function screenshot(name) {
  await sleep(200);
  const { data } = await call("Page.captureScreenshot");
  writeFileSync(join(dir, name + ".png"), Buffer.from(data, "base64"));
}
async function open(name) {
  const { root } = await call("DOM.getDocument");
  const { nodeId } = await call("DOM.querySelector", {
    nodeId: root.nodeId,
    selector: "input[type=file]",
  });
  await call("DOM.setFileInputFiles", { nodeId, files: [join(dir, name)] });
}

function observe() {
  const p = (window.probe = { lines: [], loads: 0 });
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (...args) {
    this.addEventListener(
      "message",
      ({ data }) => {
        if (data.replay) {
          p.plan = data.replay;
          p.loads++;
        }
      },
      { capture: true, once: true },
    );
    return post.apply(this, args);
  };
  const proto = CanvasRenderingContext2D.prototype;
  const originals = {};
  for (const method of ["clearRect", "moveTo", "lineTo"]) {
    originals[method] = proto[method];
    proto[method] = function (...args) {
      if (method === "clearRect") p.lines = [];
      if (method === "lineTo")
        p.lines.push([
          ...p.point,
          ...args,
          this.getLineDash().length > 0,
          this.globalAlpha,
          this.strokeStyle,
        ]);
      if (method !== "clearRect") p.point = args;
      return originals[method].apply(this, args);
    };
  }
  p.stop = () => Object.assign(proto, originals);
  p.state = () => {
    const r = p.plan;
    return r.kind.map((kind, k) => [
      r.x[k],
      r.y[k],
      r.threads[r.thread[k]].id,
      !!r.attached[k],
      r.stitches[k],
      r.moves[k],
      kind,
    ]);
  };
  p.input = (selector, value) => {
    const input = document.querySelector(selector);
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(input),
      "value",
    ).set.call(input, value);
    input.dispatchEvent(
      new Event(input.tagName === "SELECT" ? "change" : "input", {
        bubbles: true,
      }),
    );
  };
  p.draw = () => performance.getEntriesByName("viewer.draw").at(-1);
}

function linesFor(project, states, k, travel, zoom, highlight, w, h) {
  const xs = states.map((s) => s[0]),
    ys = states.map((s) => s[1]);
  const l = Math.min(...xs),
    r = Math.max(...xs),
    b = Math.min(...ys),
    t = Math.max(...ys);
  const scale = zoom * Math.min((w - 88) / (r - l), (h - 112) / (t - b));
  const point = ([x, y]) => [
    w / 2 + scale * (x - (l + r) / 2),
    h / 2 - scale * (y - (b + t) / 2),
  ];
  const colors = new Map(
    project.design.palette.threads.map(({ id, color }) => [
      id,
      "#" +
        [color.red, color.green, color.blue]
          .map((c) => c.toString(16).padStart(2, "0"))
          .join(""),
    ]),
  );
  const expected = [];
  for (let i = 1; i <= k; i++) {
    const kind = project.stitch_plan.commands[i - 1].kind;
    const jump = kind === "JUMP";
    if (kind !== "STITCH" && !(travel && jump)) continue;
    const prev = states[i - 1],
      curr = states[i];
    expected.push([
      ...point(prev),
      ...point(curr),
      jump,
      !highlight || highlight === curr[2] ? 1 : 0.15,
      jump ? (prev[3] ? "#ff983c" : "#a984ff") : colors.get(curr[2]),
    ]);
  }
  return expected;
}

async function canvas(
  key,
  project,
  states,
  k,
  travel = false,
  zoom = 1,
  highlight = null,
) {
  const [w, h, actual] = await evaluate(
    "(()=>{const c=document.querySelector('canvas').getBoundingClientRect();return [c.width,c.height,probe.lines]})()",
  );
  const expected = linesFor(project, states, k, travel, zoom, highlight, w, h);
  record(key, expected.length, actual.length, {
    cursor: k,
    travel,
    zoom,
    highlight,
  });
  for (let i = 0; i < expected.length; i++) {
    const a = actual[i],
      b = expected[i];
    assert.ok(
      a.every((v, j) =>
        typeof v === "number" ? Math.abs(v - b[j]) < 1e-6 : v === b[j],
      ),
      key + " segment " + i + " " + a + " vs " + b,
    );
  }
}

async function seek(k) {
  const t = await evaluate(
    "(async()=>{const start=performance.now();probe.input('input[type=range]'," +
      k +
      ");await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return [probe.draw().detail.k,probe.draw().duration,performance.now()-start]})()",
  );
  assert.equal(t[0], k);
  return { k, draw_ms: t[1], two_frames_ms: t[2] };
}

async function save(name) {
  const cancel = !name;
  const sheet = name?.endsWith(".txt");
  const status = cancel
    ? "Save canceled."
    : sheet
      ? "Thread sheet saved."
      : "DST saved.";
  await click(sheet ? ".dst-actions button" : "dialog .export");
  execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-File",
      "tests/phase01-save.ps1",
      "-AppId",
      pid,
      ...(cancel ? ["-Cancel"] : ["-Evidence", dir, "-Name", name]),
    ],
    { timeout: 35000, stdio: "inherit" },
  );
  await waitFor(
    'document.querySelector(".dst-actions [role=status]")?.innerText===' +
      JSON.stringify(status),
  );
  if (!cancel) assert.ok(existsSync(join(dir, name)));
}

async function load(key) {
  const count = await evaluate("probe.loads");
  await open(key + ".json");
  await waitFor(
    "probe.loads>" +
      count +
      " && !document.querySelector('.notice') && probe.draw()?.detail.k===probe.plan.n && !!document.querySelector('canvas')?.width",
  );
  assert.equal(await evaluate('document.querySelectorAll("canvas").length'), 1);
}

// Delay only delivery of A's real response through the Tauri debug callback map.
function delayReport() {
  const callbacks = window.__TAURI_INTERNALS__.callbacks;
  const get = callbacks.get;
  callbacks.get = function (id) {
    const callback = get.call(this, id);
    if (!callback) return callback;
    return (data) => {
      if (data?.thread_ids?.join() === "G1,T2,I3") {
        delete callbacks.get;
        probe.release = () => callback(data);
      } else callback(data);
    };
  };
}

async function stalePreflight() {
  const before = readdirSync(dir).filter((f) => f.endsWith(".dst"));
  await load("star");
  const rev = await evaluate("probe.plan.revision");
  await evaluate("(" + delayReport.toString() + ")()");
  await click("header .export");
  await waitFor("!!probe.release");
  await button("Close export");
  await load("hole");
  record("same-revision", rev, await evaluate("probe.plan.revision"));
  await click("header .export");
  await waitFor("!!document.querySelector('dialog .export')");
  const visible = await evaluate("document.querySelector('dialog').innerText");
  assert.ok(visible.includes("728"));
  await evaluate("probe.release()");
  await sleep(250);
  record(
    "late-motif-after-hole",
    visible,
    await evaluate("document.querySelector('dialog').innerText"),
  );
  assert.deepEqual(
    readdirSync(dir).filter((f) => f.endsWith(".dst")),
    before,
  );
  await save("after-race.dst");
  assert.deepEqual(
    readFileSync(join(dir, "after-race.dst")),
    readFileSync(join(dir, "hole.expected.dst")),
  );
  await button("Close export");
}

async function keypress(key, windowsVirtualKeyCode) {
  for (const type of ["keyDown", "keyUp"])
    await call("Input.dispatchKeyEvent", {
      type,
      key,
      ...(type === "keyDown" && key === "Enter" ? { text: "\r" } : {}),
      code: key,
      windowsVirtualKeyCode,
    });
}

async function viewport(width, height, deviceScaleFactor) {
  await call("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor,
    mobile: false,
  });
  await waitFor(
    "innerWidth===" +
      width +
      " && innerHeight===" +
      height +
      " && Math.abs(devicePixelRatio-" +
      deviceScaleFactor +
      ")<1e-6",
  );
  await sleep(250);
}

// Measure the actual WebView, including fractional backing sizes and scrollable regions.
function inspectLayout() {
  const canvas = document.querySelector("canvas");
  const rect = canvas?.getBoundingClientRect();
  const errors = [];
  if (canvas && document.documentElement.scrollHeight > innerHeight)
    errors.push("viewer page scroll");
  if (
    canvas &&
    (canvas.width !== Math.round(rect.width * devicePixelRatio) ||
      canvas.height !== Math.round(rect.height * devicePixelRatio))
  )
    errors.push("backing size");
  for (const el of document.querySelectorAll(
    "html,header,footer,.timeline,.transport,.tools,aside,dialog,.dst-body,.dst-actions",
  )) {
    if (el.scrollWidth > el.clientWidth + 1)
      errors.push("overflow " + (el.className || el.tagName));
  }
  for (const el of document.querySelectorAll(
    "header button,footer button,.tools button,.dst-actions button,.timeline b",
  )) {
    const box = el.getBoundingClientRect();
    if (
      box.left < 0 ||
      box.right > innerWidth ||
      box.bottom > innerHeight ||
      box.top < 0
    )
      errors.push("clipped " + el.innerText);
  }
  for (const row of document.querySelectorAll(
    ".tools,.timeline,.transport,header,.dst-actions",
  )) {
    const boxes = [...row.children]
      .filter((e) => e.offsetWidth)
      .map((e) => e.getBoundingClientRect());
    if (
      boxes.some((a, i) =>
        boxes
          .slice(i + 1)
          .some(
            (b) =>
              a.left < b.right &&
              b.left < a.right &&
              a.top < b.bottom &&
              b.top < a.bottom,
          ),
      )
    )
      errors.push("overlap " + row.className);
  }
  return errors;
}
async function checkLayout(name) {
  await screenshot(name);
  record(name, [], await evaluate("(" + inspectLayout.toString() + ")()"));
}

// Compare actual line positions relative to the viewport center, independent of Fit.
function centeredPreview() {
  const c = document.querySelector("canvas");
  const { width, height } = c.getBoundingClientRect();
  return [
    c === probe.canvas,
    probe.loads,
    probe.draw().detail.k,
    probe.lines.map(([x, y, u, v]) =>
      [x - width / 2, y - height / 2, u - width / 2, v - height / 2].map((n) =>
        Math.round(n * 1000),
      ),
    ),
  ];
}

async function checkWorkspace() {
  await evaluate("void (probe.canvas = document.querySelector('canvas'))");
  const preview = () => evaluate("(" + centeredPreview.toString() + ")()");
  const before = await preview();
  await viewport(640, 600, 1);
  record(
    "narrow-collapse",
    false,
    await evaluate("!!document.querySelector('aside')"),
  );
  record("zoom-after-collapse", before, await preview());
  await button("Inspector");
  await checkLayout("gap-narrow");
  record("zoom-after-reopen", before, await preview());
  await viewport(1280, 720, 1);
  record("zoom-after-restore", before, await preview());
  await evaluate("delete probe.canvas");
}

function measuredColors() {
  const style = (selector) =>
    getComputedStyle(document.querySelector(selector));
  const panel = style("header").backgroundColor;
  return {
    primary: [
      style("header .export").color,
      style("header .export").backgroundColor,
    ],
    controlEdge: [
      style("header select").borderTopColor,
      style("header select").backgroundColor,
    ],
    buttonEdge: [style("header .export").backgroundColor, panel],
    title: [style("h1").color, panel],
    secondary: [style("aside .sub").color, style("aside").backgroundColor],
    pressed: [
      style("header .icon[aria-pressed]").color,
      style("header .icon[aria-pressed]").backgroundColor,
    ],
    focus: [style("header .export").outlineColor, panel],
    controls: [
      style(".cluster button").color,
      style(".cluster").backgroundColor,
    ],
  };
}

async function designReview() {
  await load("star");
  const k = await evaluate("probe.plan.kind.indexOf('TRIM')");
  assert.ok(k > 0);
  await seek(k - 1);
  await evaluate(
    "document.querySelector('[aria-label=\"Previous command\"]').focus()",
  );
  await keypress("ArrowRight", 39);
  await waitFor("document.querySelector('strong').innerText==='TRIM'");
  await screenshot("trim");
  await evaluate("document.querySelector('.open').focus()");
  await keypress("Tab", 9);
  record(
    "keyboard-export",
    true,
    await evaluate(
      "document.activeElement.matches('header .export:focus-visible')",
    ),
  );
  const colors = await evaluate("(" + measuredColors.toString() + ")()");
  await keypress("Enter", 13);
  await waitFor("!!document.querySelector('dialog .export')");
  colors.warning = await evaluate(
    "[getComputedStyle(document.querySelector('.warnings h3')).color,getComputedStyle(document.querySelector('dialog')).backgroundColor]",
  );
  writeFileSync(join(dir, "colors.json"), JSON.stringify(colors, null, 2), {
    flag: "wx",
  });
  await keypress("Escape", 27);
  await waitFor("!document.querySelector('dialog')");
  record(
    "escape-returns-focus",
    [true, k],
    await evaluate(
      "[document.activeElement.matches('header .export'),Number(document.querySelector('input[type=number]').value)]",
    ),
  );
  await seek(await evaluate("probe.plan.n"));
  await call("Emulation.clearDeviceMetricsOverride");
  await sleep(300);
  await checkLayout("motif-native");
  for (const [w, h, dpr] of [
    [1366, 768, 1.25],
    [1920, 1080, 1.5],
    [640, 600, 1],
  ]) {
    await viewport(w, h, dpr);
    await checkLayout("motif-" + w);
    await click("header .export");
    await waitFor("!!document.querySelector('dialog .export')");
    await checkLayout("review-" + w);
    await button("Close export");
  }
  const project = JSON.parse(readFileSync(join(dir, "mixed.json")));
  project.name = project.design.name =
    "تطريز مغربي تقليدي · " + "Long design name ".repeat(6) + "الزليج";
  project.design.palette.threads.forEach((t, i) => {
    const value = i * 255;
    t.color = { ...t.color, red: value, green: value, blue: value };
  });
  writeFileSync(join(dir, "names.json"), JSON.stringify(project), {
    flag: "wx",
  });
  await load("names");
  await seek(1);
  await checkLayout("names-640");
  await click("header .export");
  await waitFor("!!document.querySelector('dialog .export')");
  await checkLayout("names-review-640");
  await button("Close export");
  await viewport(1280, 720, 1);
}

async function checkAppearance() {
  const point = await evaluate(`(()=>{
    probe.last=probe.draw();probe.index=probe.plan;probe.count=probe.loads;
    const box=document.querySelector('[aria-label="Light surface"]').getBoundingClientRect();
    return {x:box.left+10,y:box.top+10}
  })()`);
  await call("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
  await waitFor(
    "document.querySelector('[aria-label=\"Light surface\"]').matches(':hover')",
  );
  await button("Light surface");
  await sleep(200);
  await screenshot("light-100k");
  await button("Light surface");
  await call("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: 400,
    y: 300,
  });
  await sleep(150);
  record(
    "hover-and-surface-reuse",
    true,
    await evaluate(
      "probe.last===probe.draw() && probe.index===probe.plan && probe.loads===probe.count",
    ),
  );
}

async function exercise(key) {
  console.log("Viewer", key);
  const bytes = readFileSync(join(dir, key + ".json"));
  const project = JSON.parse(bytes);
  const n = project.stitch_plan.commands.length;
  const capture = ["solid", "hole", "star", "mixed"].includes(key);
  if (key === "holes") await evaluate("void probe.stop()");
  await load(key);
  const metrics = await evaluate(
    "({first_draw_ms:probe.draw().duration,load_ms:performance.getEntriesByName('viewer.load').at(-1).duration,commands:probe.plan.n})",
  );
  record(key + "-load", n, metrics.commands, {
    ...metrics,
    canvas_observer: capture,
  });
  if (capture) {
    const truth = JSON.parse(readFileSync(join(dir, key + ".states.json")));
    const actual = await evaluate("probe.state()");
    record(key + "-prefixes", n + 1, actual.length);
    for (let i = 0; i <= n; i++)
      assert.deepEqual(
        actual[i],
        [...truth[i], i ? project.stitch_plan.commands[i - 1].kind : "START"],
        key + " state " + i,
      );
    await canvas(key + "-sewn", project, truth, n);
    if (key === "star") await screenshot("motif");
    if (key === "hole") {
      await screenshot("hole");
      for (const k of [20, 21, 22, 23, 22]) {
        await seek(k);
        const vals = await evaluate(
          '[document.querySelector("strong").innerText,document.querySelector(".coords").innerText.replace(/\\s+/g," "),document.querySelector(".timeline b").innerText]',
        );
        record(
          "hole-" + k,
          [
            project.stitch_plan.commands[k - 1].kind,
            "Needle X " + truth[k][0] + " Y " + truth[k][1] + " mm",
            truth[k][4] + " / 46",
          ],
          vals,
        );
        if (k === 22) await canvas("gap-hidden", project, truth, k);
      }
      await screenshot("hole-hidden");
      await seek(n);
    }
    await button("Travel");
    await button("Zoom in");
    await click(".palette button");
    await sleep(170);
    await canvas(
      key + "-travel",
      project,
      truth,
      n,
      true,
      1.4,
      project.design.palette.threads[0].id,
    );
    if (key === "hole") {
      await seek(22);
      await button("Events");
      await screenshot("hole-travel");
      await button("Events");
      await button("Travel");
      await sleep(170);
      await canvas(
        "gap-zoom-hidden",
        project,
        truth,
        22,
        false,
        1.4,
        project.design.palette.threads[0].id,
      );
      await checkWorkspace();
    }
  } else {
    const seeks = [];
    for (const ratio of [0.25, 0.9, 0.1, 1])
      seeks.push(await seek(Math.floor(n * ratio)));
    record(key + "-seeks", n, seeks.at(-1).k, { seeks });
  }
  if (key === "100k") await checkAppearance();
  const position = await evaluate(
    'document.querySelector("input[type=number]").value',
  );
  await click("header .export");
  await waitFor("!!document.querySelector('dialog .export')");
  if (key === "star") await screenshot("preflight");
  if (key === "solid") {
    await save(null);
    assert.ok(!existsSync(join(dir, key + ".dst")));
    record(
      "cancel-save",
      "Save canceled.",
      await evaluate(
        "document.querySelector('.dst-actions [role=status]').innerText",
      ),
    );
  }
  if (capture) await save(key + ".txt");
  await save(key + ".dst");
  if (key === "mixed") {
    const extra = "تطريز test.dst";
    await save(extra);
    assert.deepEqual(
      readFileSync(join(dir, extra)),
      readFileSync(join(dir, key + ".dst")),
    );
  }
  await button("Close export");
  await waitFor("!document.querySelector('dialog')");
  assert.equal(
    await evaluate('document.querySelector("input[type=number]").value'),
    position,
  );
  assert.deepEqual(readFileSync(join(dir, key + ".json")), bytes);
  record(
    key + "-saved",
    true,
    readFileSync(join(dir, key + ".dst")).equals(
      readFileSync(join(dir, key + ".expected.dst")),
    ),
  );
}

// Reuse the same native observer, reference canvas checks and dialog driver in Phase 02.
export {
  dir,
  pid,
  stage,
  socket,
  record,
  until,
  call,
  evaluate,
  waitFor,
  click,
  button,
  screenshot,
  observe,
  canvas,
  seek,
  save,
  viewport,
};

if (standalone) await runPhaseOne();

async function runPhaseOne() {
  try {
    const nativeDisplay = await evaluate(
      "({width:innerWidth,height:innerHeight,dpr:devicePixelRatio})",
    );
    await call("Emulation.setDeviceMetricsOverride", {
      width: 1280,
      height: 720,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await waitFor('document.body.innerText.split("Connected").length===3');
    record(
      "dashboard",
      2,
      await evaluate('document.body.innerText.split("Connected").length-1'),
      { agent: await evaluate("navigator.userAgent"), nativeDisplay },
    );
    await screenshot("dashboard");
    await evaluate("(" + observe.toString() + ")()");
    // Give the smoke test its default layout even if the operator hid the panel.
    const key = "stitch-os.viewer.inspector";
    const saved = await evaluate("localStorage.getItem('" + key + "')");
    try {
      await evaluate("localStorage.removeItem('" + key + "')");
      await click('a[href="#viewer"]');
      await waitFor("!!document.querySelector('.viewer')");
    } finally {
      if (saved !== null)
        await evaluate(
          "localStorage.setItem('" + key + "'," + JSON.stringify(saved) + ")",
        );
    }
    await waitFor(
      "probe.loads===1 && !!document.querySelector('canvas')?.width",
    );
    await button("Play");
    await waitFor(
      "Number(document.querySelector('input[type=number]').value)>0 && !!document.querySelector('[aria-label=Pause]')",
    );
    await button("Pause");
    for (const key of [
      "solid",
      "hole",
      "star",
      "mixed",
      "holes",
      "1k",
      "10k",
      "100k",
    ])
      await exercise(key);
    await stalePreflight();
    await designReview();
    await load("legacy");
    await click("header .export");
    const stop = await waitFor(
      "document.querySelector('dialog [role=alert]')?.innerText",
    );
    record("legacy-stop", true, stop.includes("Command 6 STOP"), {
      message: stop,
    });
    await button("Close export");
    await button("Play");
    await waitFor(
      "document.querySelector('strong').innerText==='STOP' && !!document.querySelector('[aria-label=Play]')",
    );
    record(
      "legacy-pause",
      "6",
      await evaluate("document.querySelector('input[type=number]').value"),
    );
    await button("Play");
    await waitFor("document.querySelector('strong').innerText==='END'");
    const stale = JSON.parse(readFileSync(join(dir, "hole.json")));
    stale.design.revision++;
    writeFileSync(join(dir, "invalid.json"), JSON.stringify(stale), {
      flag: "wx",
    });
    await open("invalid.json");
    const message = await waitFor(
      "document.querySelector('[role=alert]')?.innerText",
    );
    record(
      "stale",
      true,
      message.includes("stale") && message.includes("Still showing Sample."),
      { message },
    );
    await button("Back to dashboard");
    await waitFor('document.body.innerText.split("Connected").length===3');
    for (const [w, h, dpr] of [
      [640, 600, 1],
      [1366, 768, 1.25],
      [1920, 1080, 1.5],
    ]) {
      await viewport(w, h, dpr);
      await checkLayout("dashboard-" + w);
    }
  } finally {
    socket.close();
  }
}
