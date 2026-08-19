import Controller from "sap/ui/core/mvc/Controller";
import UIComponent from "sap/ui/core/UIComponent";
import Router from "sap/ui/core/routing/Router";
import Model from "sap/ui/model/Model";
import JSONModel from "sap/ui/model/json/JSONModel";
import ResourceModel from "sap/ui/model/resource/ResourceModel";
import ResourceBundle from "sap/base/i18n/ResourceBundle";
import Component from "../Component";

/**
 * Base controller with typed convenience accessors shared by all controllers.
 *
 * @namespace id.apnv.app.admin.controller
 */
export default class BaseController extends Controller {

    protected getComponent(): Component {
        return this.getOwnerComponent() as Component;
    }

    protected getRouter(): Router {
        return this.getComponent().getRouter();
    }

    protected getModel(name?: string): Model | undefined {
        return this.getView()?.getModel(name);
    }

    protected getAppModel(): JSONModel {
        return this.getComponent().getModel("app") as JSONModel;
    }

    protected getLaunchpadModel(): JSONModel {
        return this.getComponent().getModel("launchpad") as JSONModel;
    }

    protected getResourceBundle(): ResourceBundle {
        const i18nModel = this.getComponent().getModel("i18n") as ResourceModel;
        return i18nModel.getResourceBundle() as ResourceBundle;
    }

    protected getText(key: string, args?: string[]): string {
        return this.getResourceBundle().getText(key, args) ?? key;
    }

    protected navTo(route: string, parameters?: object): void {
        this.getRouter().navTo(route, parameters);
    }
}
