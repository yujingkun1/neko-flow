# Neko Flow activity-probe iOS bridge

The bridge keeps the capability contract stable on iOS. Cross-application usage data requires a separately provisioned Screen Time / DeviceActivity entitlement and extension. Until that is configured, the plugin safely returns the current app foreground state and an explicit unavailable status.
