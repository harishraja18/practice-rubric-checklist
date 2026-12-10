/* Free client-side Python runner powered by Pyodide (WebAssembly in-browser) */
const PYODIDE_INDEX_URL = "https://cdn.jsdelivr.net/pyodide/v0.27.4/full/";

let pyodideReadyPromise = null;

async function ensurePyodide() {
  if (!pyodideReadyPromise) {
    pyodideReadyPromise = (async () => {
      importScripts(`${PYODIDE_INDEX_URL}pyodide.js`);
      return await loadPyodide({ indexURL: PYODIDE_INDEX_URL });
    })();
  }
  return pyodideReadyPromise;
}

const RUNNER_BOOTSTRAP = `
import io
import sys
import time
import traceback

def _cp_execute(code_str, stdin_str):
    old_stdin, old_stdout, old_stderr = sys.stdin, sys.stdout, sys.stderr
    sys.stdin = io.StringIO(stdin_str)
    out_buf = io.StringIO()
    err_buf = io.StringIO()
    sys.stdout = out_buf
    sys.stderr = err_buf
    ok = True
    start = time.perf_counter()
    try:
        compiled = compile(code_str, "main.py", "exec")
        namespace = {"__name__": "__main__"}
        exec(compiled, namespace)
    except SystemExit as exc:
        code = exc.code
        if code not in (None, 0):
            ok = False
            if isinstance(code, str):
                print(code, file=err_buf)
            else:
                print(f"Exited with code {code}", file=err_buf)
    except BaseException:
        ok = False
        tb_lines = traceback.format_exc().splitlines()
        # Trim outer worker bootstrap frames so user sees clean traceback from main.py
        filtered = []
        keep = False
        for line in tb_lines:
            if line.strip().startswith('File "main.py"') or line.startswith("Traceback "):
                keep = True
            if keep:
                filtered.append(line)
        print("\\n".join(filtered if filtered else tb_lines), file=err_buf)
    finally:
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        sys.stdin = old_stdin
        sys.stdout = old_stdout
        sys.stderr = old_stderr
    return ok, out_buf.getvalue(), err_buf.getvalue(), round(elapsed_ms, 2)
`;

let bootstrapLoaded = false;

self.onmessage = async (event) => {
  const msg = event.data || {};
  if (msg.type === "init") {
    try {
      const pyodide = await ensurePyodide();
      if (!bootstrapLoaded) {
        await pyodide.runPythonAsync(RUNNER_BOOTSTRAP);
        bootstrapLoaded = true;
      }
      self.postMessage({ type: "ready" });
    } catch (err) {
      self.postMessage({
        type: "init-error",
        error: err && err.message ? err.message : String(err),
      });
    }
    return;
  }

  if (msg.type === "run") {
    try {
      const pyodide = await ensurePyodide();
      if (!bootstrapLoaded) {
        await pyodide.runPythonAsync(RUNNER_BOOTSTRAP);
        bootstrapLoaded = true;
      }
      self.postMessage({ type: "running", id: msg.id });

      const execFn = pyodide.globals.get("_cp_execute");
      const resultProxy = execFn(msg.code || "", msg.stdin || "");
      const [ok, stdout, stderr, elapsedMs] = resultProxy.toJs();
      resultProxy.destroy();
      execFn.destroy();

      self.postMessage({
        type: "result",
        id: msg.id,
        ok: Boolean(ok),
        stdout: stdout || "",
        stderr: stderr || "",
        elapsedMs: Number(elapsedMs) || 0,
      });
    } catch (err) {
      self.postMessage({
        type: "result",
        id: msg.id,
        ok: false,
        stdout: "",
        stderr: err && err.message ? err.message : String(err),
        elapsedMs: 0,
      });
    }
  }
};
