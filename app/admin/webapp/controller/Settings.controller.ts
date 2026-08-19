import BaseController from "./BaseController";
import Theming from "sap/ui/core/Theming";
import { Select$ChangeEvent } from "sap/m/Select";
import { Switch$ChangeEvent } from "sap/m/Switch";

/**
 * Launchpad settings: theme, content density and side navigation defaults.
 *
 * @namespace id.apnv.app.admin.controller
 */
export default class Settings extends BaseController {

    public onThemeChange(event: Select$ChangeEvent): void {
        const key = event.getParameter("selectedItem")?.getKey();
        if (key) {
            Theming.setTheme(key);
        }
    }

    public onDensityChange(event: Switch$ChangeEvent): void {
        const compact = event.getParameter("state") === true;
        document.body.classList.toggle("sapUiSizeCompact", compact);
        document.body.classList.toggle("sapUiSizeCozy", !compact);
    }
}
