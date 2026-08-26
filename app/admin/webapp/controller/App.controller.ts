import BaseController from "./BaseController";
import MessageToast from "sap/m/MessageToast";
import ResponsivePopover from "sap/m/ResponsivePopover";
import Popover from "sap/m/Popover";
import StandardListItem from "sap/m/StandardListItem";
import NotificationListItem from "sap/m/NotificationListItem";
import Control from "sap/ui/core/Control";
import Event from "sap/ui/base/Event";
import { Route$MatchedEvent } from "sap/ui/core/routing/Route";
import { SideNavigation$ItemSelectEvent } from "sap/tnt/SideNavigation";
import NavigationListItem from "sap/tnt/NavigationListItem";
import { ShellBar$AvatarPressedEvent, ShellBar$MenuButtonPressedEvent, ShellBar$NotificationsPressedEvent, ShellBar$ProductSwitcherPressedEvent } from "sap/f/ShellBar";
import { SearchManager$SearchEvent } from "sap/f/SearchManager";
import { ProductSwitch$ChangeEvent } from "sap/f/ProductSwitch";
import { ListBase$ItemPressEvent } from "sap/m/ListBase";
import { NotificationListBase$CloseEvent } from "sap/m/NotificationListBase";

/**
 * Root controller: wires the ShellBar, the SideNavigation and the shell popovers
 * (product switch, notifications, user actions) together with the router.
 *
 * @namespace id.apnv.app.admin.controller
 */
export default class App extends BaseController {

    private productSwitchPopover?: Popover;
    private notificationsPopover?: ResponsivePopover;
    private userActionsPopover?: ResponsivePopover;

    public onInit(): void {
        // Apply the content density class matching the device
        this.getView()?.addStyleClass(this.getComponent().getContentDensityClass());

        // Keep the side navigation selection in sync with the current route
        const router = this.getRouter();
        (["home", "catalog", "settings"] as const).forEach((routeName) => {
            router.getRoute(routeName)?.attachMatched(this.onRouteMatched, this);
        });
    }

    private onRouteMatched(event: Route$MatchedEvent): void {
        const routeName = (event.getParameter("name") as string) ?? "home";
        this.getAppModel().setProperty("/selectedKey", routeName);
    }

    /* ------------------------------------------------------------------ */
    /* Shell bar                                                          */
    /* ------------------------------------------------------------------ */

    public onMenuButtonPressed(event: ShellBar$MenuButtonPressedEvent): void {
        const appModel = this.getAppModel();
        appModel.setProperty("/sideExpanded", !appModel.getProperty("/sideExpanded"));
    }

    public onHomePressed(): void {
        this.navTo("home");
    }

    public onShellSearch(event: SearchManager$SearchEvent): void {
        const query = event.getParameter("query") ?? "";
        this.navTo("catalog", { query: encodeURIComponent(query) });
    }

    public async onProductSwitcherPressed(event: ShellBar$ProductSwitcherPressedEvent): Promise<void> {
        const openBy = event.getParameter("button") as Control;
        if (!this.productSwitchPopover) {
            this.productSwitchPopover = await this.loadFragment({
                name: "id.apnv.app.admin.view.fragment.ProductSwitch"
            }) as Popover;
        }
        this.productSwitchPopover.openBy(openBy);
    }

    public onProductChange(event: ProductSwitch$ChangeEvent): void {
        const item = event.getParameter("itemPressed");
        const context = item?.getBindingContext("launchpad");
        const url = context?.getProperty("url") as string | undefined;
        const title = context?.getProperty("title") as string | undefined;
        this.productSwitchPopover?.close();
        if (url) {
            window.open(url, "_blank", "noopener");
        } else if (title) {
            MessageToast.show(this.getText("productOpened", [title]));
        }
    }

    public async onNotificationsPressed(event: ShellBar$NotificationsPressedEvent): Promise<void> {
        const openBy = event.getParameter("button") as Control;
        if (!this.notificationsPopover) {
            this.notificationsPopover = await this.loadFragment({
                name: "id.apnv.app.admin.view.fragment.Notifications"
            }) as ResponsivePopover;
        }
        this.notificationsPopover.openBy(openBy);
    }

    public onNotificationPress(event: Event): void {
        const item = event.getSource() as NotificationListItem;
        MessageToast.show(this.getText("notificationOpened", [item.getTitle()]));
    }

    public onNotificationClose(event: NotificationListBase$CloseEvent): void {
        const item = event.getSource() as NotificationListItem;
        const context = item.getBindingContext("launchpad");
        if (!context) {
            return;
        }
        const model = this.getLaunchpadModel();
        const notifications = (model.getProperty("/notifications") as object[]).slice();
        const index = Number(context.getPath().split("/").pop());
        notifications.splice(index, 1);
        model.setProperty("/notifications", notifications);
        this.getAppModel().setProperty("/notificationCount", notifications.length);
    }

    public async onAvatarPressed(event: ShellBar$AvatarPressedEvent): Promise<void> {
        const openBy = event.getParameter("avatar") as Control;
        if (!this.userActionsPopover) {
            this.userActionsPopover = await this.loadFragment({
                name: "id.apnv.app.admin.view.fragment.UserActions"
            }) as ResponsivePopover;
        }
        this.userActionsPopover.openBy(openBy);
    }

    public onUserActionPress(event: ListBase$ItemPressEvent): void {
        const item = event.getParameter("listItem") as StandardListItem;
        const title = item.getTitle();
        this.userActionsPopover?.close();
        if (title === this.getText("userSettings")) {
            this.navTo("settings");
            return;
        }
        MessageToast.show(this.getText("userActionSelected", [title]));
    }

    /* ------------------------------------------------------------------ */
    /* Side navigation                                                    */
    /* ------------------------------------------------------------------ */

    public onNavItemSelect(event: SideNavigation$ItemSelectEvent): void {
        const item = event.getParameter("item") as NavigationListItem;
        const key = item.getKey();

        switch (key) {
            case "home":
            case "catalog":
            case "settings":
            case "bot-configuration":
                this.navTo(key);
                break;
            case "help":
                MessageToast.show(this.getText("helpMessage"));
                break;
            default:
                // Workspace entries filter the home page by workspace
                if (key.startsWith("ws-")) {
                    MessageToast.show(this.getText("workspaceSelected", [item.getText()]));
                    this.navTo("home");
                }
                break;
        }
    }
}
