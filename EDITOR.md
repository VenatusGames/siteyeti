# DelGuerico’s employee editor

## Local preview

Use Node.js 24 or later. Run `npm start` in the DelGuericos folder. No npm packages are required. Keep the server running while editing. Visit [the local site](http://127.0.0.1:4317/) and choose **Employee Login** in the footer.

The first administrator uses the private `first-login.html` file in the sibling `.delguericos-private` folder. Open it and follow the link to choose an email and password. The setup link works once and expires in 24 hours. Restarting the server before setup issues a new link. Keep the file private. Store the administrator credentials in a password manager.

## Staff

Use **Employee access** to make a single-use link for a specific employee’s email address. Send it privately through a trusted channel. The recipient enters that email and chooses a password. Invitations expire in 24 hours. Creating another invitation for the same address invalidates the first.

To remove an editor or reset their access, revoke their login. This ends their sessions immediately. Invite the address again if they should return. Only the administrator manages employees. Signed-in sessions expire after eight hours or a server restart.

## Publishing

* Choose **Notifications** to add, edit or remove a dated notice. **Show as the homepage alert** highlights one item and links to the full notice. Uncheck the option and publish again to remove the alert. A future date changes ordering only. Publication is immediate.
* Use the page tabs for homepage copy, services, recycling, safety and careers. List fields take one item per line. Payment links and contact destinations stay fixed.
* Choose **Publish changes**, then **View page**. If another employee has published since you opened the editor, copy your pending changes before reloading to pick up the latest version.
* **Recent changes** shows the last five publications. The SQLite file retains earlier revisions. The original 56 notices and initial copy seed a new database.

## Hosting

This is a local preview. To support remote employees, run one persistent Node.js process and a private, backed-up data directory. Proxy the website and API together over HTTPS to the loopback port. Preserve the public Host header. Set `SITE_ORIGIN` to the exact public HTTPS origin, `PORT` to the internal port, and `DG_DATA` to a private absolute directory outside the website and source control. Protect that directory with operating-system permissions. Never publish the database, setup file or parent workspace.

The server serves the current HTML from the database and by default refreshes the local HTML copies on publication. Set `DG_EXPORT=0` to run on a read-only site directory. `npm run build` refreshes the HTML copies from the selected database. Static files alone cannot sign employees in or save edits. Edit the homepage template in `src/home.html` and interior templates in `src/render.mjs`, since generated HTML is replaced on build.

For an isolated production installation use a fresh private directory and create production accounts there. Local invitation links only work on the computer running the preview. Use `npm test` for isolated access and publishing tests.
