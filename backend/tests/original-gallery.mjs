import assert from "node:assert/strict";

export async function checkGallery(page,project,record=async()=>{}) {
  const root=new URL(page.url()).origin+"/#/Projects/"+project+"/Production/";
  const viewer=page.locator(".spViewer");
  const files=page.locator(".spGallery");
  await page.goto(root+"Gallery");
  await files.getByRole("button",{name:"Cyan.png"}).first().click();
  const picture=viewer.getByRole("img",{name:"Cyan.png"});
  await picture.waitFor();
  const src=await picture.getAttribute("src");
  assert.match(src,/^\/api\/v1\/files\/[a-f0-9-]+\/versions\/[a-f0-9-]+\/content$/);
  assert.equal(await picture.evaluate(async el=>{await el.decode();return el.naturalWidth}),12);
  await record("gallery",page);
  await viewer.getByRole("button",{name:"Cyan.png"}).click();
  const details=page.getByRole("dialog");
  await details.waitFor();
  await details.getByText("Cyan.png",{exact:true}).first().waitFor();
  await record("details",page);
  await details.getByRole("button",{name:"Close",exact:true}).click();
  await page.goto(root+"Player");
  const video=viewer.locator("video");
  await video.waitFor();
  assert.equal(await files.getByRole("button",{name:"Cyan.png"}).count(),0);
  await files.getByRole("button",{name:"Sample.mp4"}).first().click();
  await page.waitForFunction(()=>document.querySelector(".spViewer video")?.readyState>0);
  assert.deepEqual(await video.evaluate(el=>[el.videoWidth,el.videoHeight,el.duration]),[640,360,2]);
  await video.evaluate(el=>{el.currentTime=1.25;});
  await page.waitForFunction(()=>{const el=document.querySelector(".spViewer video");return !el.seeking&&el.currentTime>1.24});
  await video.evaluate(el=>el.play());
  await page.waitForFunction(()=>document.querySelector(".spViewer video").currentTime>1.45);
  await video.evaluate(el=>el.pause());
  const selected=await video.getAttribute("src");
  await record("player",page);
  await page.reload();
  await video.waitFor();
  // Reload starts at the first available video, which can be a newer master.
  const first=(await files.getByRole("button").first().innerText()).trim();
  await viewer.getByRole("button",{name:first,exact:true}).waitFor();
  await files.getByRole("button",{name:"Sample.mp4",exact:true}).first().click();
  await page.waitForFunction(url=>document.querySelector(".spViewer video")?.getAttribute("src")===url,selected);
  await page.waitForFunction(()=>document.querySelector(".spViewer video")?.readyState>0);
  assert.equal(await video.evaluate(el=>el.duration),2);
  await viewer.getByRole("button",{name:"Sample.mp4"}).click();
  await details.getByText("Sample.mp4",{exact:true}).first().waitFor();
  const link=details.locator(".sourceButton .recordLink").filter({hasText:"Motion test"}).first();
  // Version 1 is still downloadable, but it no longer occupies this shot.
  assert.equal(await link.count(),0);
  await details.getByRole("button",{name:"Close",exact:true}).click();
  await files.getByRole("button",{name:"Second.mp4"}).first().click();
  await viewer.getByRole("button",{name:"Second.mp4"}).click();
  await link.waitFor();
  await record("linked-take",page);
  await link.click();
  await page.frameLocator("iframe[title=SceneFlow]").locator(".sft-clip").first().waitFor({timeout:23000});
  const selector=Buffer.from(new URL(page.url()).hash.split("/").at(-1).slice(1),"base64url").toString();
  assert.ok(new URLSearchParams(selector).get("source"));
  await record("linked-edit",page);
}
