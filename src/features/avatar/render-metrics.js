/** Optional review instrumentation; never enabled in the normal visitor path. */
export function createRenderMetrics(renderer, enabled) {
  const samples = { gpuMs: [], cpuMs: [], frameMs: [], discardedQueries: 0 };
  if (!enabled) return { samples, begin() {}, end() {}, frame() {}, reset() {}, dispose() {} };
  const gl = renderer.getContext(),
    extension = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const queue = [];
  let current,
    started,
    generation = 0;
  const push = (array, value) => {
    array.push(value);
    if (array.length > 900) array.shift();
  };
  samples.gpuTimerAvailable = Boolean(extension);
  return {
    samples,
    reset() {
      samples.gpuMs.length = samples.cpuMs.length = samples.frameMs.length = 0;
      generation++;
    },
    frame(milliseconds) {
      push(samples.frameMs, milliseconds);
    },
    begin() {
      if (extension) {
        const disjoint = gl.getParameter(extension.GPU_DISJOINT_EXT);
        while (queue.length && gl.getQueryParameter(queue[0].query, gl.QUERY_RESULT_AVAILABLE)) {
          const sample = queue.shift();
          if (!disjoint && sample.generation === generation)
            push(samples.gpuMs, gl.getQueryParameter(sample.query, gl.QUERY_RESULT) / 1e6);
          else samples.discardedQueries++;
          gl.deleteQuery(sample.query);
        }
        if (queue.length < 12) {
          current = gl.createQuery();
          gl.beginQuery(extension.TIME_ELAPSED_EXT, current);
        }
      }
      started = performance.now();
    },
    end() {
      push(samples.cpuMs, performance.now() - started);
      if (current) {
        gl.endQuery(extension.TIME_ELAPSED_EXT);
        queue.push({ query: current, generation });
        current = null;
      }
    },
    dispose() {
      queue.forEach((sample) => gl.deleteQuery(sample.query));
    },
  };
}
