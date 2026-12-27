import { cp, mkdir } from 'node:fs/promises';
await mkdir('dist', {recursive:true});
for (const item of ['index.html','src','data']) await cp(item, 'dist/' + item, {recursive:true});
console.log('Built static site in dist/');
