sap.ui.define([
    "sap/fe/test/JourneyRunner",
	"id/apnv/app/botconfiguration/test/integration/pages/BotConfigMain.gen"
], function (JourneyRunner, BotConfigMainGenerated) {
    'use strict';

    const runner = new JourneyRunner({
        launchUrl: sap.ui.require.toUrl('id/apnv/app/botconfiguration') + '/test/flpSandbox.html#idapnvappbotconfiguration-tile',
        pages: {
			onTheBotConfigMainGenerated: BotConfigMainGenerated
        },
        async: true
    });

    return runner;
});

