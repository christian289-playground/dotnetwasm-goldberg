import { Group } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { loadSculta } from 'sculta-3d/edge';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const status = document.querySelector('#status');
let engine;

export async function boot() {
  const url = import.meta.resolve('./_framework/dotnet.js');
  const [{ dotnet }, cad] = await Promise.all([
    import(url), loadSculta(fetch(new URL('./sculta.wasm', import.meta.url)))
  ]);
  engine = cad;
  const runtime = await dotnet.create();
  const exports = await runtime.getAssemblyExports(runtime.getConfig().mainAssemblyName);
  document.querySelector('#runtime').textContent = exports.Host.Runtime();
  return { exports, runtime };
}

// One session per shape: edits never share a part name or an undo history.
export function generate(code, format = 'glb') {
  const session = engine.createSession();
  try {
    const result = session.eval(code, { strict: true });
    if (!result.ok) throw new Error(result.text);
    return Object.keys(result.parts).map(name => session.exportBytes(format, { part: name }));
  } finally {
    session.free();
  }
}

// Every named solid keeps its own material; together they form one group.
export async function part(code) {
  const group = new Group();
  for (const { scene } of await Promise.all(generate(code).map(bytes => loader.parseAsync(bytes.buffer, '')))) group.add(scene);
  return group;
}

export async function model(name) {
  return (await loader.loadAsync(`./models/${name}.glb`)).scene;
}

export function ready(message = '실행 준비 완료') {
  status.textContent = message;
  document.body.dataset.state = 'ready';
}

export function fail(error) {
  console.error(error);
  status.textContent = `불러오기 실패: ${error.message || error}`;
  document.body.dataset.state = 'error';
}
