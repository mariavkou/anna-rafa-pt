import { createPackageEmailHandler } from './handler.js';

Deno.serve(createPackageEmailHandler({env:(name: string)=>Deno.env.get(name)}));
