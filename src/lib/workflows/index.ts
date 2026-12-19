import { registerWorkflows } from "@lovable.dev/workflows-sdk";
import { paymentNotification } from "./payment-notification";
export default registerWorkflows({ workflows: [paymentNotification] });
