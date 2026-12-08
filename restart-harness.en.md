# Harness Restart: Delayed Script

Runs as a separate process, waits 180 seconds (to allow the current response to be delivered),
then stops the application and restarts it. Logs to
`Reports\.restart-log.txt`.

Stopping is done by process name without `/T`: otherwise the script would kill itself
along with the tree.

$ErrorActionPreference = 'Continue'
