// Compile with tsconfig.browser.json to ensure the public API works without @types/node.
import type { FileSystem } from "modus-ts/platform";
import * as browser from "@modus-ts/platform-browser";

const files: FileSystem<Blob | FileSystemFileHandle, FileSystemFileHandle> = browser.FileSystem;
void files;
