import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const metadata=JSON.parse(fs.readFileSync(path.join(root,'public/data/basemap.json'),'utf8'));
const png=fs.readFileSync(path.join(root,'public/data/basemap.png'));
const expected={west:-112.1,east:-109.4,south:31.3,north:32.85};
const sig=Buffer.from([137,80,78,71,13,10,26,10]);
const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0;}
function validate(m,b){
 assert.ok(b.length>100000&&b.length<5000000,'bounded real map image');
 assert.ok(b.subarray(0,8).equals(sig),'PNG signature');
 assert.equal(m.crs,'EPSG:4326','geographic export required');
 for(const[k,v]of Object.entries(expected))assert.ok(Number.isFinite(m.extent[k])&&Math.abs(m.extent[k]-v)<1e-8,'extent '+k);
 assert.equal(m.width,1350);assert.equal(m.height,775);
 assert.equal(b.readUInt32BE(16),m.width);assert.equal(b.readUInt32BE(20),m.height);
 assert.equal(m.bytes,b.length);
 assert.equal(m.sha256,crypto.createHash('sha256').update(b).digest('hex'),'SHA-256 match');
 assert.match(m.dataUrl,/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/);
 assert.ok(Buffer.from(m.dataUrl.split(',')[1],'base64').equals(b),'embedded bytes equal standalone PNG');
 const source=new URL(m.sourceUrl);
 assert.equal(source.hostname,'basemap.nationalmap.gov');
 assert.equal(source.pathname,'/arcgis/rest/services/USGSTopo/MapServer/export');
 assert.equal(source.searchParams.get('bboxSR'),'4326');
 assert.equal(source.searchParams.get('imageSR'),'4326');
 assert.equal(source.searchParams.get('bbox'),'-112.1,31.3,-109.4,32.85');
 assert.equal(source.searchParams.get('size'),'1350,775');
 assert.equal(new URL(m.licenseUrl).hostname,'www.usgs.gov');
 assert.ok(m.attribution.includes('U.S. Geological Survey'));
 assert.match(m.sourceCredits,/Data refreshed September 4, 2026/);
 assert.match(m.offlineUse,/stored locally/);
 assert.match(m.scaleNote,/not a detailed road/);
 assert.ok(Number.isFinite(Date.parse(m.fetchedAt)));
 assert.ok(m.scale>800000&&m.scale<900000);
 assert.ok(Math.abs(m.georeferencing.degreesPerPixel[0]-0.002)<1e-10);
 assert.ok(Math.abs(m.georeferencing.degreesPerPixel[1]+0.002)<1e-10);
 assert.equal(m.exportResponse.extent.spatialReference.wkid,4326);
 let offset=8;let ended=false;const types=[];const idat=[];
 while(offset<b.length){
  assert.ok(offset+12<=b.length,'complete chunk header');
  const length=b.readUInt32BE(offset);const type=b.toString('ascii',offset+4,offset+8);
  assert.ok(length<=b.length-offset-12,'complete chunk bytes');
  const chunk=b.subarray(offset+4,offset+8+length);
  assert.equal(crc32(chunk),b.readUInt32BE(offset+8+length),'PNG CRC '+type);
  types.push(type);
  if(type==='IDAT')idat.push(b.subarray(offset+8,offset+8+length));
  offset+=length+12;
  if(type==='IEND'){assert.equal(length,0);ended=true;break;}
 }
 assert.equal(types[0],'IHDR');
 assert.ok(ended&&offset===b.length,'IEND without trailing bytes');
 assert.ok(idat.length>0);
 assert.equal(b[24],8,'8-bit raster');
 assert.ok([2,6].includes(b[25]),'RGB/RGBA raster');
 assert.equal(b[28],0,'non-interlaced');
 const channels=b[25]===6?4:3;
 const expectedDecoded=m.height*(m.width*channels+1);
 const decoded=zlib.inflateSync(Buffer.concat(idat),{maxOutputLength:expectedDecoded});
 assert.equal(decoded.length,expectedDecoded,'complete pixel stream');
 for(let y=0;y<m.height;y++)assert.ok(decoded[y*(m.width*channels+1)]<=4,'valid PNG scanline filter');
 assert.ok(new Set(decoded).size>128,'nonconstant image content');
 return true;
}
validate(metadata,png);
let controls=0;
for(const change of [
 m=>m.extent.west=-113,
 m=>m.crs='EPSG:3857',
 m=>m.width=960,
 m=>m.dataUrl='https://example.com/live-map.png',
 m=>m.dataUrl='data:image/png;base64,'+Buffer.from('not a map').toString('base64'),
 m=>m.sha256='0'.repeat(64),
 m=>m.attribution='',
 m=>m.sourceUrl=m.sourceUrl.replace('imageSR=4326','imageSR=3857')
]){
 const broken=structuredClone(metadata);change(broken);assert.throws(()=>validate(broken,png));controls++;
}
const corrupt=Buffer.from(png);corrupt[100]^=1;
const changed=structuredClone(metadata);
changed.sha256=crypto.createHash('sha256').update(corrupt).digest('hex');
changed.dataUrl='data:image/png;base64,'+corrupt.toString('base64');
assert.throws(()=>validate(changed,corrupt),/PNG CRC/);controls++;
console.log('MAP_CHECKS_PASSED');
console.log(JSON.stringify({width:metadata.width,height:metadata.height,bytes:png.length,sha256:metadata.sha256,rejectedNegativeControls:controls}));

