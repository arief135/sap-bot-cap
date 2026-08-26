using {id.apnv.sap.bot as db} from '../db/schema';

service ManagementService @(path: '/management') {

    // ─── Bot Configuration ─────────────────────────────────────────────────────

    @odata.draft.enabled
    entity BotConfig           as
        projection on db.BotConfig
        excluding {
            telegramToken,
            webhookSecret
        }
        actions {
            action activate();
        };

    // Separate action to update sensitive fields
    action   updateBotSecrets(configId: UUID,
                              telegramToken: String,
                              webhookSecret: String);

    function getWebhookStatus(baseUrl: String) returns {
        status   : Boolean;
        webhook  : String;
    };

    action syncWebhook(baseUrl: String);
    
    // ─── Authorization ──────────────────────────────────────────────────────────

    @odata.draft.enabled
    entity AuthorizedUser      as projection on db.AuthorizedUser;

    @odata.draft.enabled
    entity AuthorizedGroup     as projection on db.AuthorizedGroup;

    // ─── MCP Servers ────────────────────────────────────────────────────────────

    @odata.draft.enabled
    entity McpServer           as
        projection on db.McpServer
        excluding {
            apiKey
        }
        actions {
            action testConnection() returns String;
        };

    action   updateMcpApiKey(serverId: UUID,
                             apiKey: String);

    // ─── Conversation History ───────────────────────────────────────────────────

    @readonly
    entity ConversationThread  as projection on db.ConversationThread;

    @readonly
    entity ConversationMessage as projection on db.ConversationMessage;

    // ─── Cross-cutting Actions ──────────────────────────────────────────────────

    action   resetConversation(telegramUserId: String) returns String;

    function getBotStatus()                            returns {
        active       : Boolean;
        configName   : String;
        model        : String;
        threadCount  : Integer;
        messageCount : Integer;
    };
}

// ─── Fiori UI Annotations ─────────────────────────────────────────────────────

annotate ManagementService.BotConfig with @(
    UI.Identification     : [
        {
            $Type : 'UI.DataFieldForAction',
            Action: 'ManagementService.activate',
            Label : 'Activate'
        },
        {
            $Type : 'UI.DataFieldForAction',
            Action: 'ManagementService.updateBotSecrets',
            Label : 'Update Secrets'
        }
    ],
    UI.LineItem           : [
        {
            Value: name,
            Label: 'Name'
        },
        {
            Value: ollamaModel,
            Label: 'Model'
        },
        {
            Value: ollamaBaseUrl,
            Label: 'Ollama URL'
        },
        {
            Value: active,
            Label: 'Active'
        },
        {
            Value: modifiedAt,
            Label: 'Last Modified'
        }
    ],
    UI.FieldGroup #Details: {
        Label: 'Configuration',
        Data : [
            {Value: name},
            {Value: ollamaBaseUrl},
            {Value: ollamaModel},
            {Value: maxContextMessages},
            {Value: active}
        ]
    },
    UI.FieldGroup #Prompt : {
        Label: 'System Prompt',
        Data : [{Value: systemPrompt}]
    },
    UI.Facets             : [
        {
            $Type : 'UI.ReferenceFacet',
            Label : 'Details',
            Target: '@UI.FieldGroup#Details'
        },
        {
            $Type : 'UI.ReferenceFacet',
            Label : 'System Prompt',
            Target: '@UI.FieldGroup#Prompt'
        }
    ],
    UI.SelectionFields    : [
        name,
        active
    ]
);

annotate ManagementService.AuthorizedUser with @(
    UI.LineItem           : [
        {
            Value: telegramUserId,
            Label: 'Telegram User ID'
        },
        {
            Value: telegramUsername,
            Label: 'Username'
        },
        {
            Value: displayName,
            Label: 'Display Name'
        },
        {
            Value: role,
            Label: 'Role'
        },
        {
            Value: active,
            Label: 'Active'
        }
    ],
    UI.FieldGroup #Details: {
        Label: 'User Details',
        Data : [
            {Value: telegramUserId},
            {Value: telegramUsername},
            {Value: displayName},
            {Value: role},
            {Value: active},
            {Value: notes}
        ]
    },
    UI.Facets             : [{
        $Type : 'UI.ReferenceFacet',
        Label : 'Details',
        Target: '@UI.FieldGroup#Details'
    }],
    UI.SelectionFields    : [
        telegramUsername,
        role,
        active
    ]
);

annotate ManagementService.AuthorizedGroup with @(
    UI.LineItem           : [
        {
            Value: telegramGroupId,
            Label: 'Group ID'
        },
        {
            Value: groupName,
            Label: 'Group Name'
        },
        {
            Value: active,
            Label: 'Active'
        }
    ],
    UI.FieldGroup #Details: {
        Label: 'Group Details',
        Data : [
            {Value: telegramGroupId},
            {Value: groupName},
            {Value: active},
            {Value: notes}
        ]
    },
    UI.Facets             : [{
        $Type : 'UI.ReferenceFacet',
        Label : 'Details',
        Target: '@UI.FieldGroup#Details'
    }],
    UI.SelectionFields    : [
        groupName,
        active
    ]
);

annotate ManagementService.McpServer with @(
    UI.Identification     : [
        {
            $Type : 'UI.DataFieldForAction',
            Action: 'ManagementService.testConnection',
            Label : 'Test Connection'
        },
        {
            $Type : 'UI.DataFieldForAction',
            Action: 'ManagementService.updateMcpApiKey',
            Label : 'Update API Key'
        }
    ],
    UI.LineItem           : [
        {
            Value: name,
            Label: 'Name'
        },
        {
            Value: baseUrl,
            Label: 'Base URL'
        },
        {
            Value: active,
            Label: 'Active'
        },
        {
            Value: description,
            Label: 'Description'
        }
    ],
    UI.FieldGroup #Details: {
        Label: 'Server Details',
        Data : [
            {Value: name},
            {Value: description},
            {Value: baseUrl},
            {Value: ssePath},
            {Value: messagePath},
            {Value: active}
        ]
    },
    UI.Facets             : [{
        $Type : 'UI.ReferenceFacet',
        Label : 'Details',
        Target: '@UI.FieldGroup#Details'
    }],
    UI.SelectionFields    : [
        name,
        active
    ]
);

annotate ManagementService.ConversationThread with @(
    UI.Identification     : [{
        $Type : 'UI.DataFieldForAction',
        Action: 'ManagementService.resetConversation',
        Label : 'Reset Conversation'
    }],
    UI.LineItem           : [
        {
            Value: telegramUserId,
            Label: 'User ID'
        },
        {
            Value: telegramUsername,
            Label: 'Username'
        },
        {
            Value: messageCount,
            Label: 'Messages'
        },
        {
            Value: lastActivityAt,
            Label: 'Last Activity'
        }
    ],
    UI.FieldGroup #Details: {
        Label: 'Thread Details',
        Data : [
            {Value: telegramUserId},
            {Value: telegramUsername},
            {Value: telegramChatId},
            {Value: messageCount},
            {Value: lastActivityAt},
            {Value: summary}
        ]
    },
    UI.Facets             : [
        {
            $Type : 'UI.ReferenceFacet',
            Label : 'Details',
            Target: '@UI.FieldGroup#Details'
        },
        {
            $Type : 'UI.ReferenceFacet',
            Label : 'Messages',
            Target: 'messages/@UI.LineItem'
        }
    ],
    UI.SelectionFields    : [
        telegramUserId,
        telegramUsername
    ]
);

annotate ManagementService.ConversationMessage with @(UI.LineItem: [
    {
        Value: role,
        Label: 'Role'
    },
    {
        Value: content,
        Label: 'Content'
    },
    {
        Value: toolName,
        Label: 'Tool'
    },
    {
        Value: createdAt,
        Label: 'Time'
    }
]);
