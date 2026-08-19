import BaseComponent from "sap/ui/core/UIComponent";
import { createDeviceModel } from "./model/models";
import Device from "sap/ui/Device";
import JSONModel from "sap/ui/model/json/JSONModel";

/**
 * @namespace id.apnv.app.admin
 */
export default class Component extends BaseComponent {

	public static metadata = {
		manifest: "json",
        interfaces: [
            "sap.ui.core.IAsyncContentCreation"
        ]
	};

    public init(): void {
        super.init();

        // Device model (used for responsive behavior)
        const deviceModel = new JSONModel(Device);
        deviceModel.setDefaultBindingMode("OneWay");
        this.setModel(deviceModel, "device");

        // App state model
        const appModel = new JSONModel({
            selectedKey: "home",
            sideExpanded: !Device.system.phone,
            notificationCount: 3
        });
        this.setModel(appModel, "app");

        // Initialize routing
        this.getRouter().initialize();
    }

    /**
     * Content density class depending on touch support, applied by the App controller.
     */
    public getContentDensityClass(): string {
        return Device.support.touch ? "sapUiSizeCozy" : "sapUiSizeCompact";
    }
}