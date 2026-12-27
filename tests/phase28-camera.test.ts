import test from 'node:test';
import assert from 'node:assert/strict';
import { assessFrame } from '../src/lib/documents/frame-quality';
test('camera guidance uses resolution, exposure, motion, edges and sharpness',()=>{
 const pixels=new Uint8ClampedArray(160*100*4);
 const read=(last?:Uint8Array)=>assessFrame(pixels,160,100,1280,720,last);
 assert.equal(assessFrame(pixels,160,100,320,180).hint,'resolution');
 assert.equal(read().hint,'dark');
 pixels.fill(255); assert.equal(read().hint,'glare');
 pixels.fill(120); const flat=read(); assert.equal(read(flat.pixels).hint,'focus');
 for(let i=0;i<16000;i++)pixels.fill((i+Math.floor(i/160))%2?80:190,i*4,i*4+4);
 assert.equal(read(flat.pixels).hint,'motion');
 assert.equal(read(read().pixels).hint,'steady');
});
