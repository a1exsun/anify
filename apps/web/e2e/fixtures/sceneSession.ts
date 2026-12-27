import { test, type Page } from '@playwright/test';

/** Signs in to a scene that the test answers itself. Call it after the route for the rest of the scene. */
export async function answerSceneSession(page: Page): Promise<void> {
  const { project, config } = test.info();
  await page.route(`${config.metadata.sceneOrigin}/session`, (route) => route.fulfill({
    status: 204,
    headers: { 'Access-Control-Allow-Origin': project.use.baseURL!, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'Authorization' },
  }));
}
