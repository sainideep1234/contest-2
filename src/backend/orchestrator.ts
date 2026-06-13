import type {
  QueuedStep,
  StepResult,
  StepState,
  StepStatus,
  Workflow,
  WorkflowState,
} from "../types/workflow";
import { getWorkflow, setWorkflow } from "./workflow-store";
import { getReadySteps } from "./dag";
import { stepQueue } from "../queue/step-queue";
import { resultQueue } from "../queue/result-queue";

/**
 * TODO: Implement this class.
 *
 * The orchestrator is the brain of the system. It ties together
 * the DAG resolver, step queue, result queue, and pod manager.
 *
 * submitWorkflow(workflow):
 *   1. Store workflow in workflow-store with all steps as PENDING
 *   2. Run getReadySteps() to find immediately runnable steps
 *   3. Push each ready step into the step queue
 *   4. Mark those steps as QUEUED in workflow-store
 *
 * IMPORTANT: Store the workflow state before enqueueing the first ready step.
 * Result events can come back quickly, and the result handler must be able
 * to find the workflow in workflow-store.
 *
 * start():
 *   - Begin consuming from the result queue
 *   - Begin draining the step queue (send steps to pod manager)
 *   - For Section 1: sequential is fine
 *   - For Section 2: run parallel dispatch
 *
 * On StepResult received (from result queue consumer):
 *   1. Update the step's status in workflow-store
 *   2. If COMPLETED: run getReadySteps() again, enqueue newly unblocked steps
 *   3. Check if all steps done → update workflow status to "completed" or "failed"
 *
 * INVARIANT: Backend is the ONLY place that writes stepStatus.
 * Pod manager only pushes events. Orchestrator reads events and updates state.
 */

export class Orchestrator {
  async submitWorkflow(workflow: Workflow): Promise<void> {
    const workflowPresent = getWorkflow(workflow.workflowId);

    if (!workflowPresent) {
      const stepsStatusOfWorkFlow: Record<string, StepState> = {};

      workflow.steps.forEach((step) => {
        stepsStatusOfWorkFlow[step.id] = {
          podId: null,
          status: "PENDING",
          stepId: step.id,
        };
      });

      const workFlowState: WorkflowState = {
        status: "pending",
        steps: workflow.steps,
        stepState: stepsStatusOfWorkFlow,
        workflowId: workflow.workflowId,
      };
      setWorkflow(workflow.workflowId, workFlowState);
    }

    const stepsToRun = getReadySteps(workflowPresent!.steps, {});
    // push to queue
    stepsToRun.forEach((step) => {
      const queEle: QueuedStep = {
        command: step.command,
        enqueuedAt: Date.now(),
        stepId: step.id,
        workflowId: workflow.workflowId,
      };

      workflowPresent!.status = "running";
      stepQueue.enqueue(queEle);
    });
  }

  async start(): Promise<void> {
    async function checkStepAndTheirworkFlowId(stepResult: StepResult) {
      const workFlowAvailbel = getWorkflow(stepResult.workflowId);
      if (!workFlowAvailbel) {
        return;
      }

      if (stepResult.status === "FAILED" && stepResult.error) {
        Object.entries(workFlowAvailbel.stepState).forEach(([key, entries]) => {
          if (entries.stepId === stepResult.stepId) {
            workFlowAvailbel.stepState[key] = {
              podId: stepResult.podId,
              status: stepResult.status,
              stepId: stepResult.stepId,
              error: stepResult.error,
            };
          }
        });
      }

      if (stepResult.status === "COMPLETED") {
        // get all a workflow all steps
        const stepStatus: Record<string, StepStatus> = {};
        stepStatus[stepResult.stepId] = stepResult.status;

        Object.entries(workFlowAvailbel.stepState).forEach(([key, entries]) => {
          if (entries.stepId === stepResult.stepId) {
            entries = {
              podId: stepResult.podId,
              status: stepResult.status,
              stepId: stepResult.stepId,
              stdout: stepResult.stdout,
            };
          }
        });
        getReadySteps(workFlowAvailbel.steps, stepStatus);
      }

      // check a step result from pod and changing status in workFlowStore
      Object.entries(workFlowAvailbel.stepState ).forEach(([key , stepState])=>{
        if(stepState.status === "COMPLETED")
      })
    }

    resultQueue.consume(checkStepAndTheirworkFlowId);


  }
}

export const orchestrator = new Orchestrator();
