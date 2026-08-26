using ManagementService as service from '../../srv/management-service';

annotate service.BotConfig with @(UI.FieldGroup #formMacro: {Data: [
    {
        $Type: 'UI.DataField',
        Value: ollamaBaseUrl,
        Label: 'ollamaBaseUrl',
    },
    {
        $Type: 'UI.DataField',
        Value: ollamaModel,
        Label: 'ollamaModel',
    },
    {
        $Type: 'UI.DataField',
        Value: systemPrompt,
        Label: 'systemPrompt',
    },
], }, );
