// Midom helper, not upstream Three.js. All URLs remain inside this revision grant.
import {LoadingManager, TextureLoader, AudioLoader} from './three.module.min.js';
import {GLTFLoader} from './loaders/GLTFLoader.js';
import {OBJLoader} from './loaders/OBJLoader.js';
import {MTLLoader} from './loaders/MTLLoader.js';
import {HDRLoader} from './loaders/HDRLoader.js';

export function disposeObject(object) {
    const seen = new Set();
    function dispose(item) {
        if (!item || seen.has(item)) return;
        seen.add(item);
        if (item.isTexture) item.source?.data?.close?.();
        item.dispose?.();
    }
    object.traverse?.(node => {
        dispose(node.geometry);
        for (const material of [].concat(node.material || [])) {
            for (const value of Object.values(material)) if (value?.isTexture) dispose(value);
            dispose(material);
        }
    });
    object.removeFromParent?.();
}

export function createAssetSession({assets = [], draco = false} = {}) {
    const root = new URL('../../', import.meta.url);
    const pack = new URL('./', import.meta.url);
    const controller = new AbortController();
    const retained = new Set();
    let decoder, decoderReady, disposed = false;
    const allow = new Set(assets.map(value => {
        const url = new URL(value, document.baseURI);
        if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname + 'assets/') ||
            url.search || url.hash || url.username || url.password) throw new Error('Use a bound /assets/ alias in this revision.');
        return url.href;
    }));
    const manager = new LoadingManager();
    manager.setURLModifier(value => {
        const url = new URL(value, document.baseURI);
        if (url.protocol === 'blob:') return value;
        if (allow.has(url.href) || (draco &&
            ['draco_decoder.js', 'draco_wasm_wrapper.js', 'draco_decoder.wasm'].some(name =>
                url.href === new URL('draco/' + name, pack).href))) return url.href;
        throw new Error('Asset dependency is not explicitly bound: ' + url.pathname.split('/').pop());
    });
    async function fetchBytes(alias) {
        if (disposed) throw new DOMException('Asset session ended', 'AbortError');
        const url = new URL(alias, document.baseURI);
        if (!allow.has(url.href)) throw new Error('Add this bound alias to the session assets list.');
        const response = await fetch(url, {signal: controller.signal, credentials: 'omit', redirect: 'error'});
        if (!response.ok) throw new Error(`Asset unavailable (${response.status}); reopen preview if access expired.`);
        return response;
    }
    function release(value) {
        if (value?.scene) disposeObject(value.scene);
        else if (value?.isObject3D) disposeObject(value);
        else {value?.source?.data?.close?.(); value?.dispose?.();}
    }
    async function guarded(operation) {
        const pending = Promise.resolve().then(() => {
            if (disposed) throw new DOMException('Asset session ended', 'AbortError');
            return operation();
        }).then(value => {
            if (disposed) {release(value); throw new DOMException('Asset session ended', 'AbortError');}
            retained.add(value);
            return value;
        });
        let abort, timer;
        const ended = new Promise((_, reject) => {
            abort = () => reject(new DOMException('Asset session ended', 'AbortError'));
            if (controller.signal.aborted) abort();
            else controller.signal.addEventListener('abort', abort, {once: true});
        });
        const deadline = new Promise((_, reject) => {timer = setTimeout(() => {
            reject(new Error('Asset loading timed out; check dependencies and reopen the preview.'));
            session.dispose();
        }, 120000);});
        try {return await Promise.race([pending, ended, deadline]);}
        finally {clearTimeout(timer); controller.signal.removeEventListener('abort', abort);}
    }
    async function gltfLoader() {
        const loader = new GLTFLoader(manager);
        const supported = new Set([
            'KHR_draco_mesh_compression', 'KHR_lights_punctual', 'KHR_materials_clearcoat',
            'KHR_materials_dispersion', 'KHR_materials_ior', 'KHR_materials_sheen',
            'KHR_materials_specular', 'KHR_materials_transmission', 'KHR_materials_iridescence',
            'KHR_materials_anisotropy', 'KHR_materials_unlit', 'KHR_materials_volume',
            'KHR_texture_transform', 'KHR_mesh_quantization', 'KHR_materials_emissive_strength',
            'EXT_materials_bump', 'EXT_texture_webp', 'EXT_mesh_gpu_instancing',
        ]);
        loader.register(parser => {
            const required = parser.json.extensionsRequired || [];
            const unsupported = required.filter(name => !supported.has(name));
            if (unsupported.length) throw new Error('Unsupported required GLB extensions: ' + unsupported.join(', '));
            if (!draco && required.includes('KHR_draco_mesh_compression')) {
                throw new Error('This model requires the Draco asset pack and draco:true.');
            }
            return {name: 'MIDOM_asset_constraints'};
        });
        if (draco) {
            decoderReady ||= import('./loaders/DRACOLoader.js').then(({DRACOLoader}) => {
                if (disposed) throw new DOMException('Asset session ended', 'AbortError');
                // r180's dispose terminates workers but does not reject their
                // pending tasks or guard late decoder initialization.
                class ManagedDracoLoader extends DRACOLoader {
                    async _getWorker(id, cost) {
                        await this._initDecoder();
                        if (disposed) {this.dispose(); throw new DOMException('Asset session ended', 'AbortError');}
                        const worker = await super._getWorker(id, cost);
                        if (!worker.midomErrorHandler) {
                            worker.midomErrorHandler = true;
                            worker.addEventListener('error', event => {
                                event.preventDefault();
                                for (const task of Object.values(worker._callbacks)) task.reject(new Error('Draco worker failed; check decoder/WASM support.'));
                            });
                        }
                        return worker;
                    }
                    dispose() {
                        for (const worker of this.workerPool) {
                            for (const task of Object.values(worker._callbacks)) task.reject(new DOMException('Asset session ended', 'AbortError'));
                        }
                        super.dispose();
                        this.decoderPending?.then(() => super.dispose()).catch(() => {});
                        return this;
                    }
                }
                decoder = new ManagedDracoLoader(manager).setDecoderPath(new URL('draco/', pack).href).setWorkerLimit(1);
                return decoder;
            });
            loader.setDRACOLoader(await decoderReady);
        }
        return loader;
    }
    const session = {
        loadGLB(alias) {return guarded(async () => {
            const data = await (await fetchBytes(alias)).arrayBuffer();
            const loader = await gltfLoader();
            return loader.parseAsync(data, new URL('../assets/', document.baseURI).href);
        });},
        loadOBJ(alias, materialAlias) {return guarded(async () => {
            const source = await (await fetchBytes(alias)).text();
            const loader = new OBJLoader(manager);
            if (materialAlias) {
                const text = await (await fetchBytes(materialAlias)).text();
                const materials = new MTLLoader(manager).parse(text, new URL('../assets/', document.baseURI).href);
                loader.setMaterials(materials);
            }
            return loader.parse(source);
        });},
        loadHDR(alias) {return guarded(() => new HDRLoader(manager).loadAsync(manager.resolveURL(alias)));},
        loadTexture(alias) {return guarded(() => new TextureLoader(manager).loadAsync(manager.resolveURL(alias)));},
        loadAudio(alias) {return guarded(() => new AudioLoader(manager).loadAsync(manager.resolveURL(alias)));},
        dispose() {
            if (disposed) return;
            disposed = true;
            controller.abort();
            manager.abort();
            decoder?.dispose();
            for (const value of retained) release(value);
            retained.clear();
            window.removeEventListener('pagehide', session.dispose);
        },
    };
    window.addEventListener('pagehide', session.dispose, {once: true});
    return session;
}
