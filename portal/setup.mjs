import { createHash, timingSafeEqual } from "node:crypto";

// The installer keeps the random secret offline. Only a digest is provisioned.
export function setupGate(env) {
  if (!env.PORTAL_SETUP_SHA256) return null;
  const digest = env.PORTAL_SETUP_SHA256;
  const expiry = Number(env.PORTAL_SETUP_EXPIRES);
  if (!/^[a-f0-9]{64}$/.test(digest) || !Number.isSafeInteger(expiry) ||
      expiry > Date.now() + 86400000 + 60000)
    throw Error("Invalid first-start configuration.");
  const hash = Buffer.from(digest, "hex");
  return async (req, initialize) => {
    if (req.method !== "POST" || req.headers["x-portal-setup"] !== "1")
      throw Object.assign(Error("Invalid setup request."), { status: 403 });
    const parts = [];
    let n = 0;
    for await (const part of req) {
      if ((n += part.length) > 4096) throw Error("Request too large.");
      parts.push(part);
    }
    const { key, people } = JSON.parse(Buffer.concat(parts));
    if (Date.now() >= expiry || typeof key !== "string" ||
        !timingSafeEqual(hash, createHash("sha256").update(key).digest()))
      throw Object.assign(Error("Check the setup key and its expiry."), { status: 403 });
    if (!Array.isArray(people) || people.length !== 2)
      throw Error("Enter two people.");
    return initialize(people.map(({ name, email }) => {
      if (typeof name !== "string" || typeof email !== "string" || email.length > 180)
        throw Error("Enter a name and email for each person.");
      return { name, email };
    }));
  };
}

export const setupPage = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Set up KHP3</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f3f5f7;color:#192438;font:16px/1.5 system-ui}
main{max-width:590px;margin:5vh auto;padding:28px;background:white;border-radius:16px}
h1{font-size:26px;letter-spacing:-.03em;margin:6px 0}p{margin:6px 0 18px;color:#475568}
label,legend{font-weight:600;font-size:14px}fieldset{padding:0;border:0;margin:20px 0}
input,button{width:100%;border:1px solid #b9c4d0;border-radius:7px;font:inherit;padding:10px;margin-top:6px}
button,a{background:#184e42;color:white;font-weight:600;cursor:pointer}a{display:inline-block;padding:10px 20px;border-radius:6px}
code{display:block;padding:8px;background:#eef3f4;overflow-wrap:anywhere;user-select:all}
small{color:#184e42;letter-spacing:.15em;font-weight:bold}#error{color:#ab2436}
</style></head><body><main>
<small>KAZI HOUSE PRODUCTIONS</small><h1>Set up KHP3</h1>
<form id="setup" autocomplete="off">
<p>Choose the two people who will open the studio. Both can set their own passwords with private invitations. No email will be sent.</p>
<label>Private setup key<input type="password" name="key" autocomplete="off" required></label>
<fieldset><legend>1 · You, the administrator</legend>
<input name="admin" aria-label="Administrator name" placeholder="Your full name" maxlength="80" required>
<input name="adminEmail" aria-label="Administrator email" type="email" placeholder="Your sign-in email" maxlength="180" required></fieldset>
<fieldset><legend>2 · A colleague who can review your requests</legend>
<input name="reviewer" aria-label="Reviewer name" placeholder="Colleague’s full name" maxlength="80" required>
<input name="reviewerEmail" aria-label="Reviewer email" type="email" placeholder="Their sign-in email" maxlength="180" required></fieldset>
<button>Create two private invitations</button><p id="error" role="alert"></p>
</form>
<section hidden><p>Save these codes privately now. They are shown once and expire in 24 hours. Give your colleague only their code. Each person selects “Use an invitation code” on the sign-in page.</p>
<div id="codes"></div><a href="/">Continue to sign in</a></section>
</main><script src="/setup.js"></script></body></html>`;

export const setupScript = `
const form = document.querySelector("form");
form.onsubmit = async (event) => {
  event.preventDefault();
  const button = form.querySelector("button");
  button.disabled = true;
  const data = new FormData(form);
  const person = role => ({name:data.get(role), email:data.get(role+"Email")});
  try {
    const result = await fetch("/setup", {
      method:"POST", headers:{"X-Portal-Setup":"1","Content-Type":"application/json"},
      body:JSON.stringify({key:data.get("key").trim(),people:[person("admin"),person("reviewer")]})
    });
    const rows = await result.json();
    if(!result.ok) throw Error(rows.error || "Could not complete setup.");
    form.reset();
    form.hidden = true;
    for (const row of rows) {
      const email = document.createElement("strong");
      const code = document.createElement("code");
      email.textContent = row.email;
      code.textContent = row.code;
      document.getElementById("codes").append(email,code,document.createElement("br"));
    }
    document.querySelector("section").hidden = false;
  } catch (error) {
    document.getElementById("error").textContent = error.message;
    button.disabled = false;
  }
};
window.addEventListener("pagehide",()=>{form.reset();document.getElementById("codes").replaceChildren()});
`;
