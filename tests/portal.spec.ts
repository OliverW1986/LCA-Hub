import { expect,test } from "@playwright/test";

test("fictional dashboard renders and fits the viewport",async({page,isMobile})=>{
  await page.goto("/");
  await expect(page).toHaveURL(/\/preview$/);
  await expect(page.getByRole("heading",{name:"Welcome, Alex."})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Announcements"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Upcoming events"})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  if(isMobile){
    await page.getByRole("button",{name:"Open navigation"}).click();
    await expect(page.getByRole("navigation",{name:"Chapter navigation"})).toBeVisible();
    await page.getByRole("button",{name:"Close navigation",exact:true}).last().click();
    await expect(page.getByRole("navigation",{name:"Chapter navigation"})).toBeHidden();
  }
});

test("direct member, administration, and attachment URLs require sign-in",async({page,request})=>{
  for(const path of ["/tasks","/shifts","/officer/shifts","/admin","/api/files/10000000-0000-4000-8000-000000000001"]){
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading",{name:"Chapter sign-in"})).toBeVisible();
  }
  const manifest=await request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBe(true);
  expect((await manifest.json()).display).toBe("standalone");
  const login=await request.get("/login");
  expect(login.headers()["cache-control"]).toContain("no-store");
});
