import BaseController from "./BaseController";
import MessageToast from "sap/m/MessageToast";
import SearchField from "sap/m/SearchField";
import GenericTile, { GenericTile$PressEvent } from "sap/m/GenericTile";
import GridContainer from "sap/f/GridContainer";
import Filter from "sap/ui/model/Filter";
import FilterOperator from "sap/ui/model/FilterOperator";
import ListBinding from "sap/ui/model/ListBinding";
import Event from "sap/ui/base/Event";
import { Route$MatchedEvent } from "sap/ui/core/routing/Route";

/**
 * App catalog: searchable list of every app known to the launchpad
 * (the alternative to the FLP App Finder).
 *
 * @namespace id.apnv.app.admin.controller
 */
export default class Catalog extends BaseController {

    public onInit(): void {
        this.getRouter().getRoute("catalog")?.attachMatched(this.onRouteMatched, this);
    }

    private onRouteMatched(event: Route$MatchedEvent): void {
        const args = event.getParameter("arguments") as { query?: string };
        const query = args.query ? decodeURIComponent(args.query) : "";
        const searchField = this.byId("catalogSearch") as SearchField;
        searchField.setValue(query);
        this.applyFilter(query);
    }

    public onCatalogSearch(event: Event): void {
        const query = ((event.getParameter as (name: string) => string | undefined)("newValue")
            ?? (event.getParameter as (name: string) => string | undefined)("query")
            ?? "");
        this.applyFilter(query);
    }

    private applyFilter(query: string): void {
        const grid = this.byId("catalogGrid") as GridContainer;
        const binding = grid.getBinding("items") as ListBinding;
        if (!binding) {
            return;
        }
        if (!query) {
            binding.filter([]);
            return;
        }
        binding.filter(new Filter({
            filters: [
                new Filter("header", FilterOperator.Contains, query),
                new Filter("subheader", FilterOperator.Contains, query)
            ],
            and: false
        }));
    }

    public onTilePress(event: GenericTile$PressEvent): void {
        const tile = event.getSource() as GenericTile;
        const header = tile.getBindingContext("launchpad")?.getProperty("header") as string;
        MessageToast.show(this.getText("tileLaunched", [header]));
    }
}
