const { performance } = require('node:perf_hooks');

const routes = ['subjects', 'tutors?limit=9', 'class-requests?limit=9', 'center-jobs?limit=9'];
const sampleCount = 30;

async function measure(route) {
  const start = performance.now();
  const response = await fetch(`http://127.0.0.1:5000/api/v1/${route}`);
  const result = await response.json();
  const elapsed = performance.now() - start;
  if (!response.ok || !result.success) throw new Error(`${route}: HTTP ${response.status}`);
  return elapsed;
}

async function main() {
  for (const route of routes) {
    await measure(route);
    const samples = [];
    for (let index = 0; index < sampleCount; index++) samples.push(await measure(route));
    const ordered = [...samples].sort((left, right) => left - right);
    const percentile = (fraction) => ordered[Math.ceil(sampleCount * fraction) - 1].toFixed(1);
    console.log(`${route} n=${sampleCount} p50=${percentile(0.5)} p95=${percentile(0.95)} max=${percentile(1)}`);
    console.log(`ms: ${samples.map((value) => value.toFixed(3)).join(' ')}`);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
