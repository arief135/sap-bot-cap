import BaseController from "./BaseController";
import MessageToast from "sap/m/MessageToast";
import GenericTile, { GenericTile$PressEvent } from "sap/m/GenericTile";

/**
 * Home page: renders the tile groups and launches "apps" on tile press.
 *
 * @namespace id.apnv.app.admin.controller
 */
export default class Home extends BaseController {

    public onTilePress(event: GenericTile$PressEvent): void {
        const tile = event.getSource() as GenericTile;
        const context = tile.getBindingContext("launchpad");
        if (!context) {
            return;
        }

        const target = context.getProperty("target") as string | undefined;
        const header = context.getProperty("header") as string;

        if (target === "catalog" || target === "settings") {
            this.navTo(target);
            return;
        }
        if (target?.startsWith("http")) {
            window.open(target, "_blank", "noopener");
            return;
        }
        MessageToast.show(this.getText("tileLaunched", [header]));
    }
}
