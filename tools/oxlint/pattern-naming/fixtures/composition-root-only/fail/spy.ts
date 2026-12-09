import { RecordingMailerSpy } from "./mailer";

export function bad() {
  return new RecordingMailerSpy();
}
