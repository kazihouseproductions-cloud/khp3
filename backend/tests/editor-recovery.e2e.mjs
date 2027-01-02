// Drop the actual live connection. Reopen the same account after local storage acknowledges the edit.
export async function interruptEditor(page) {
  let disconnect;
  await page.routeWebSocket("**/api/v1/live", (socket) => {
    const server = socket.connectToServer();
    disconnect = async () => {
      await page.context().setOffline(true);
      await socket.close({ code: 1011 });
      await server.close();
    };
  });
  return async (kind, change, count = 1) => {
    const path = page.url();
    await page.getByText("Offline editing available").waitFor();
    await disconnect();
    await page.getByText(/Offline · Last synced/).waitFor();
    await change();
    await page
      .getByText("Offline · " + count + " on this device · Not saved to NAS", {
        exact: true,
      })
      .waitFor();
    await page.goto("about:blank");
    await page.context().setOffline(false);
    await page.goto(path);
    const recover = page.getByRole("button", {
      name: "Recover " + kind + " edits",
      exact: true,
    });
    await recover.click();
    await page
      .getByText("All recovered edits were confirmed by the NAS.")
      .waitFor();
    await recover.waitFor({ state: "detached" });
  };
}
