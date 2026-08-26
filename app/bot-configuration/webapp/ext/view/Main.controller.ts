import Controller from "sap/fe/core/PageController";
import Page from "sap/fe/macros/Page";
import MessageBox from "sap/m/MessageBox";
import JSONModel from "sap/ui/model/json/JSONModel";
import ODataModel from "sap/ui/model/odata/v4/ODataModel";
import Filter from "sap/ui/model/Filter";
import FilterOperator from "sap/ui/model/FilterOperator";
import type { BotConfig } from "#cds-models/id/apnv/sap/bot";

/**
 * @namespace id.apnv.app.botconfiguration.ext.view
 */
export default class Main extends Controller {

    private tokenModel = new JSONModel({
        configId: "",
        telegramToken: "",
        webhookSecret: "",
        webhookStatus: "",
        baseUrl: window.location.origin
    });

    /**
     * Called when a controller is instantiated and its View controls (if available) are already created.
     * Can be used to modify the View before it is displayed, to bind event handlers and do other one-time initialization.
     * @memberOf id.apnv.app.botconfiguration.ext.view.Main
     */
    public onInit(): void {
        super.onInit(); // needs to be called to properly initialize the page controller

        this.getView()?.setModel(this.tokenModel, "tokenModel");

        const listBinding = this.getMainModel().bindList('/BotConfig', undefined, undefined,
            new Filter("active", FilterOperator.EQ, true),
        );
        listBinding.requestContexts(0, 1).then((contexts) => {
            if (!contexts || contexts.length === 0) {
                MessageBox.error("No active bot configuration found.");
                return;
            } else {
                const activeBotConfig = contexts[0]?.getObject() as BotConfig;
                this.tokenModel.setProperty("/configId", activeBotConfig?.ID || "");
                this.tokenModel.setProperty("/telegramToken", activeBotConfig?.telegramToken || "");
                this.tokenModel.setProperty("/webhookSecret", activeBotConfig?.webhookSecret || "");

                // Fetch the webhook status from the backend
                this.fetchWebhookStatus();
            }
        });
    }

    private async fetchWebhookStatus() {
        const context = this.getMainModel()
            .bindContext('/getWebhookStatus(...)')
            .setParameter('baseUrl', window.location.origin)

        await context.invoke()

        context.requestObject()
            .then((statusData: any) => {
                this.tokenModel.setProperty("/webhookStatus", statusData?.status ? "Synced" : "Not Synced");
            }).catch((error) => {
                console.error("Error fetching webhook status:", error);
                this.tokenModel.setProperty("/webhookStatus", "Error fetching status");
            });
    }

    /**
     * Similar to onAfterRendering, but this hook is invoked before the controller's View is re-rendered
     * (NOT before the first rendering! onInit() is used for that one!).
     * @memberOf id.apnv.app.botconfiguration.ext.view.Main
     */
    // public  onBeforeRendering(): void {
    //
    //  }

    /**
     * Called when the View has been rendered (so its HTML is part of the document). Post-rendering manipulations of the HTML could be done here.
     * This hook is the same one that SAPUI5 controls get after being rendered.
     * @memberOf id.apnv.app.botconfiguration.ext.view.Main
     */
    // public  onAfterRendering(): void {
    //
    //  }

    /**
     * Called when the Controller is destroyed. Use this one to free resources and finalize activities.
     * @memberOf id.apnv.app.botconfiguration.ext.view.Main
     */
    // public onExit(): void {
    //
    //  }

    public onEdit(): void {
        const uiModel = this.getView()?.getModel("ui") as JSONModel;
        if (uiModel) {
            uiModel.setProperty("/isEditable", true);
        }
    }

    public getMainModel() {
        return this.getAppComponent()?.getModel() as ODataModel;
    }

    public async onSave(): Promise<void> {

        const telegramToken = this.tokenModel.getProperty("/telegramToken");
        const webhookSecret = this.tokenModel.getProperty("/webhookSecret");

        // Save the botToken and webhookSecret to the backend or perform any necessary actions
        // use odata action updateBotSecrets
        const mainModel = this.getMainModel();
        const context = mainModel.bindContext('/updateBotSecrets(...)')
        context.setParameter('configId', this.tokenModel.getProperty("/configId"));
        context.setParameter('telegramToken', telegramToken);
        context.setParameter('webhookSecret', webhookSecret);

        await context.invoke();

        MessageBox.success("Secrets updated.");

        const uiModel = this.getView()?.getModel("ui") as JSONModel;
        if (uiModel) {
            uiModel.setProperty("/isEditable", false);
        }
    }

    public onCancel(): void {
        const uiModel = this.getView()?.getModel("ui") as JSONModel;
        if (uiModel) {
            uiModel.setProperty("/isEditable", false);
        }
    }

    public async onSyncWebhook(): Promise<void> {
        const mainModel = this.getMainModel();
        const context = mainModel.bindContext('/syncWebhook(...)');
        context.setParameter('baseUrl', window.location.origin);

        try {
            await context.invoke();
            MessageBox.success("Webhook synced.");
        } catch (error) {
            console.error("Error syncing webhook:", error);
            MessageBox.error("Error syncing webhook. Please check the console for details.");
        }

        // Refresh the webhook status after syncing
        this.fetchWebhookStatus();
    }
}