import type { ComponentType } from "react";
import TestEcho from "./test-echo";

export const GenUiRegistry: Record<string, ComponentType<never>> = {
  TEST_ECHO: TestEcho,
};
