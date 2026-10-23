import type { Command } from "commander";
import { waitForChromeExit } from "../../browser/processes.js";
import { BrowserSession } from "../../browser/session.js";
import { FlowPilotError } from "../../core/errors.js";
import { t } from "../../i18n/index.js";
import { connect, newClient, show, type Ctx, type JsonOpt } from "../context.js";
import { stopEverything } from "../service-control.js";

export function registerLogin(program: Command, ctx: Ctx): void {
  program
    .command("login")
    .description(t("cli.login.description"))
    .option("--profile <name>", t("cli.login.profileOption"))
    .option("--wait", t("cli.login.waitOption"))
    .option("--json", t("cli.jsonOption"))
    .action(async (opts: JsonOpt & { profile?: string; wait?: boolean }, cmd: Command) => {
      await stopEverything(newClient(cmd), ctx.stopDeps);
      const openLogin =
        ctx.openLogin ??
        ((profile?: string) => new BrowserSession({ profile, headed: true }).openLogin());
      const profileDir = await openLogin(opts.profile);
      if (!opts.wait) {
        show(opts, { profileDir }, () => t("cli.login.instructions", { dir: profileDir }));
        return;
      }
      if (!opts.json) console.log(t("cli.login.waiting", { dir: profileDir }));
      await (ctx.waitForLogin ?? waitForChromeExit)(profileDir);
      const s = await (await connect(cmd)).doctor();
      show(opts, { profileDir, signedIn: s.signedIn }, () =>
        t("cli.doctor.signedIn", { value: t(s.signedIn ? "cli.yes" : "cli.no") }),
      );
      if (!s.signedIn) throw new FlowPilotError("not_signed_in", "flow.driver.notSignedIn");
    });
}
