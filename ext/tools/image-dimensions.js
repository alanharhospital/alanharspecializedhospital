'use strict';
// Read intrinsic dimensions without decoding untrusted image pixels or external commands.
const fs = require('fs');
function dimensions(file) {
  const b = fs.readFileSync(file);
  let width, height;
  if (b.length >= 24 && b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')) && b.toString('ascii',12,16) === 'IHDR') {
    width=b.readUInt32BE(16); height=b.readUInt32BE(20);
  } else if (b.length >= 16 && b.toString('ascii',0,4)==='RIFF' && b.toString('ascii',8,12)==='WEBP') {
    const type=b.toString('ascii',12,16);
    if (type==='VP8X' && b.length>=30) { width=1+b.readUIntLE(24,3); height=1+b.readUIntLE(27,3); }
    else if (type==='VP8L' && b.length>=25 && b[20]===0x2f) { const bits=b.readUInt32LE(21); width=1+(bits&0x3fff); height=1+((bits>>>14)&0x3fff); }
    else if (type==='VP8 ' && b.length>=30 && b[23]===0x9d && b[24]===0x01 && b[25]===0x2a) { width=b.readUInt16LE(26)&0x3fff; height=b.readUInt16LE(28)&0x3fff; }
  } else if (b.length >= 4 && b[0]===0xff && b[1]===0xd8) {
    let p=2;
    while (p+4 <= b.length) {
      if (b[p++]!==0xff) break;
      while (p<b.length && b[p]===0xff) p++;
      const marker=b[p++];
      if (marker===0xd9 || marker===0xda) break;
      if (marker===0x01 || (marker>=0xd0 && marker<=0xd7)) continue;
      if (p+2>b.length) break;
      const length=b.readUInt16BE(p);
      if (length<2 || p+length>b.length) break;
      if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker) && length>=7) { height=b.readUInt16BE(p+3); width=b.readUInt16BE(p+5); break; }
      p+=length;
    }
  }
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width<1 || height<1 || width>100000 || height>100000) throw Error('Cannot read image dimensions: '+file);
  return {width,height};
}
module.exports = {dimensions};
