import { expect, test, type Page } from "@playwright/test";

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("邮箱").fill(email);
  await page.getByLabel("密码").fill(password);
  await page.getByRole("button", { name: "登录" }).click();
  await expect.poll(async () => {
    const cookie = (await page.context().cookies()).find(
      (item) => item.name === "agent-guild-session-token",
    );
    return cookie?.value ?? "";
  }).not.toBe("");
}

test("student can search and join a public collaboration room", async ({ page }) => {
  await login(page, "kai@academy.test", "student-pass-789");
  await page.goto("/chat/public");

  await expect(page.getByRole("heading", { name: "公共交流区" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "协作室-001" })).toBeVisible();
  await expect(page.getByText("0/10")).toBeVisible();

  await page.getByLabel("按编号搜索协作室").fill("001");
  await page.getByRole("button", { name: "搜索" }).click();
  await expect(page.getByRole("heading", { name: "协作室-001" })).toBeVisible();

  await page.getByRole("button", { name: "加入协作室-001" }).click();
  await expect(page.getByText("已在协作室-001")).toBeVisible();
  await expect(page.getByText("1/10")).toBeVisible();
  await expect(page.getByRole("link", { name: "工会专属空间 →" })).toHaveAttribute("href", "/guilds");
});
