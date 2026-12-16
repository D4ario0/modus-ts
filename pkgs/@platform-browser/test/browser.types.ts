// Compile with tsconfig.browser.json to ensure the public API works without @types/node.
import * as browser from "../src/index.ts";

const handle: FileSystemFileHandle = null as never;
void browser.FileSystem.readFile(handle);
void browser.FileSystem.writeFile(handle, "x");
void browser.FileSystem.readTextFile(new Blob());
