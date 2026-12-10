import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

test('automatic packs load sequentially once, report state, and allow manual retry after failure', async () => {
  const calls=[];let active=0,maxActive=0,failBengali=true;
  globalThis.translationTestPipeline=async (_task,id,options)=>{
    calls.push(id);active++;maxActive=Math.max(active,maxActive);
    await new Promise(resolve=>setTimeout(resolve,5));
    active--;
    if(id.endsWith('bn')&&failBengali)throw new Error('Test offline download');
    options.progress_callback({status:'done',file:'model',loaded:100,total:100});
    return async texts=>texts.map(text=>({translation_text:'translated '+text}));
  };
  const source=(await readFile(new URL('./translate.ts',import.meta.url),'utf8')).replace('await import("@huggingface/transformers")','{pipeline:globalThis.translationTestPipeline}');
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  const module=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
  const states=[];const off=module.onTranslationProgress(()=>states.push(module.translationDownloadState('hi')),'hi');
  await Promise.all([module.autoDownloadTranslationModels(),module.autoDownloadTranslationModels()]);
  assert.equal(calls.length,2);assert.equal(maxActive,1);
  assert.ok(states.some(state=>state.downloading));assert.equal(module.isTranslationModelReady('hi'),true);
  assert.equal(module.isTranslationModelReady('bn'),false);assert.equal(module.translationDownloadState('bn').downloading,false);
  failBengali=false;assert.equal(await module.downloadTranslationModel('bn'),true);
  assert.equal(module.isTranslationModelReady('bn'),true);assert.equal(calls.length,3);
  assert.equal((await module.translateTexts(['Offering'],'bn')).get('Offering'),'translated Offering');
  await module.autoDownloadTranslationModels();assert.equal(calls.length,3);off();delete globalThis.translationTestPipeline;
});
