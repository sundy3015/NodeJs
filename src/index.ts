const buf = Buffer.alloc(3);

buf[0] = 65;
buf[1] = 66;
buf[2] = 67;
buf.buffer

console.log(buf);
// <Buffer 41 42 43>

console.log(buf.toString('ascii',0,1));
// ABC