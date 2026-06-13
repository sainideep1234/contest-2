import { read } from "node:fs";
import type { WorkflowStep, StepStatus } from "../types/workflow";

export function getReadySteps(
  steps: WorkflowStep[],
  stepStatus: Record<string, StepStatus>,
): WorkflowStep[] {
  let readySteps: WorkflowStep[] = [];
  Object.entries(stepStatus).forEach(([key, status]) => {
    steps.forEach((step) => {
      if (step.dependsOn?.length === 0) {
        readySteps.push(step);
      } else if (status === "COMPLETED" && step.dependsOn?.includes(key)) {
        const index = step.dependsOn.indexOf(key);
        if (index > -1) {
          step.dependsOn.splice(index, 1);
        }
      }
    });
  });
  return readySteps;
}
