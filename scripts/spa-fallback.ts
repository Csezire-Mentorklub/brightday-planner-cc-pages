// GitHub Pages knows no app routes: an address like /reset-password or /lists/<id>
// would be a 404 on reload. Pages serves 404.html for any unknown path, so a copy of
// index.html under that name starts the app there, and the router shows the page.
import { copyFileSync } from "node:fs";

copyFileSync("dist/index.html", "dist/404.html");
console.log("copied dist/index.html to dist/404.html");
