use framework "AppKit"
use scripting additions

property opened : {}
property tracked : {}
property baseURL : ""
property displayURL : ""
property sessionID : ""
property stopFile : ""

-- A hosted player can show the site root while loading files from a subdirectory.
on siteRoot(playerURL)
    set player to current application's NSURL's URLWithString:playerURL
    return (current application's NSURL's URLWithString:"/" relativeToURL:player)'s absoluteString() as text
end siteRoot

on run argv
    set baseURL to item 1 of argv
    set displayURL to my siteRoot(baseURL)
    set stopFile to item 2 of argv
    set sessionID to current application's NSUUID's UUID()'s UUIDString() as text
    set opened to {}
    set tracked to {}
    try
        set screen to current application's NSScreen's screens()'s firstObject()
        set {{vx, vy}, {vw, vh}} to (screen's visibleFrame()) as list
        set {{fx, fy}, {fw, fh}} to (screen's frame()) as list
        set span to (vw as integer) - 32
        if span > 1696 then set span to 1696
        set leftEdge to (vx + (vw - span) / 2) as integer
        set topEdge to (fh - vy - vh) as integer
        set rowHeight to 210
        set chromeBin to (POSIX path of (path to application "Google Chrome")) & "Contents/MacOS/Google Chrome"

        if my shouldStop() then return
        set rowIDs to my openRows(chromeBin, 1, 1, {})
        if rowIDs is {} then return my closeRows()
        set wID to first item of rowIDs
        tell application "Google Chrome" to set firstTitle to title of active tab of window id wID
        if firstTitle is ("STOP " & sessionID) then return my closeRows()
        set toolbarHeight to (last word of firstTitle) as integer
        if toolbarHeight > 60 then error "In the Chrome Guest window, choose View → Show Tabs Vertically and collapse the sidebar. Keep that window open and run the command again."
        set rowHeight to my measureHeight(wID, leftEdge, topEdge, span, rowHeight)
        if rowHeight < toolbarHeight + 200 then set rowHeight to toolbarHeight + 200
        set rowFrames to my stackFrames(leftEdge, topEdge, span, vh as integer, rowHeight)
        tell application "Google Chrome" to set bounds of window id wID to first item of rowFrames

        if my shouldStop() then return my closeRows()
        set middleIDs to my openRows(chromeBin, 2, 23, rowFrames)
        if middleIDs is {} or my shouldStop() then return my closeRows()
        set rowIDs to rowIDs & middleIDs
        my raiseRows(rowIDs)
        set frontIDs to my openRows(chromeBin, 24, 24, rowFrames)
        if frontIDs is {} or my shouldStop() then return my closeRows()
        set rowIDs to rowIDs & frontIDs
        tell application "Google Chrome" to set index of window id (last item of rowIDs) to 1
        my confirmLayout(rowIDs, rowFrames)
        if my shouldStop() then return my closeRows()
        my signalPlayback()
        repeat until my shouldStop()
            delay 0.35
        end repeat
    on error msg number code
        my closeRows()
        error msg number code
    end try
    my closeRows()
end run

-- Chrome may clamp the requested size. Wait for three stable samples at
-- the requested width instead of sleeping through the whole resize.
on measureHeight(wID, leftEdge, topEdge, span, requested)
    tell application "Google Chrome" to set bounds of window id wID to {leftEdge, topEdge, leftEdge + span, topEdge + requested}
    set previousFrame to {}
    set stable to 0
    repeat 20 times
        delay 0.02
        tell application "Google Chrome" to set actualFrame to bounds of window id wID
        set {x1, y1, x2, y2} to actualFrame
        if actualFrame is previousFrame and x2 - x1 is span and y2 - y1 ≥ requested then
            set stable to stable + 1
            if stable ≥ 2 then exit repeat
        else
            set stable to 0
        end if
        set previousFrame to actualFrame
    end repeat
    return y2 - y1
end measureHeight

on raiseRows(rowIDs)
    repeat with rowID in rowIDs
        set wID to contents of rowID
        tell application "Google Chrome" to set index of window id wID to 1
    end repeat
end raiseRows

-- Read back actual placement. Correct late Chrome resizes or focus changes
-- before the front window can release frame zero.
on confirmLayout(rowIDs, rowFrames)
    repeat 5 times
        set aligned to true
        set ordered to true
        set previousIndex to missing value
        repeat with r from 1 to 24
            set wID to item r of rowIDs
            set expectedFrame to item r of rowFrames
            tell application "Google Chrome"
                set actualFrame to bounds of window id wID
                set z to index of window id wID
                if actualFrame is not expectedFrame then
                    set aligned to false
                    set bounds of window id wID to expectedFrame
                end if
            end tell
            if previousIndex is not missing value and z ≥ previousIndex then set ordered to false
            set previousIndex to z
        end repeat
        if aligned and ordered then return
        if not ordered then my raiseRows(rowIDs)
        delay 0.02
    end repeat
    error "Could not align the 24 Chrome Guest windows."
end confirmLayout

-- Append one black cell to the front tab's fragment. This sends a hashchange
-- without enabling AppleScript JavaScript execution or exposing a control URL.
on signalPlayback()
    set {wID, tID} to last item of opened
    tell application "Google Chrome"
        set frontTab to tab id tID of window id wID
        if title of frontTab is not ("Address Bars " & my sessionID & " 24") then return
        set currentURL to URL of frontTab
        if currentURL starts with (my displayURL & "#") then set URL of frontTab to currentURL & "%E2%AC%9B"
    end tell
end signalPlayback

-- Only the last window is fully visible. Keep at least 35 points per bar.
on stackLayout(screenHeight, rowHeight)
    set maxBottom to screenHeight - 23 * 35
    if maxBottom < rowHeight then error "The screen is too short for 24 rows. Choose More Space in Displays or use a larger display."
    set stepY to (screenHeight - rowHeight) / 23
    if stepY > 37 then set stepY to 37
    set spare to screenHeight - rowHeight - (round (23 * stepY))
    return {stepY, spare div 2}
end stackLayout

on stackFrames(leftEdge, topEdge, span, screenHeight, rowHeight)
    set {stepY, insetY} to my stackLayout(screenHeight, rowHeight)
    set rowFrames to {}
    repeat with r from 1 to 24
        set y to topEdge + insetY + (round ((r - 1) * stepY))
        set end of rowFrames to {leftEdge, y, leftEdge + span, y + rowHeight}
    end repeat
    return rowFrames
end stackFrames

-- A page that exits notifies all rows. Check the first and latest arrivals.
on shouldStop()
    if (current application's NSFileManager's defaultManager()'s fileExistsAtPath:stopFile) as boolean then return true
    if opened is {} then return false
    if application "Google Chrome" is not running then return true
    repeat with pair in {first item of opened, last item of opened}
        set {wID, tID} to contents of pair
        tell application "Google Chrome"
            try
                set demoTab to tab id tID of window id wID
                if (title of demoTab) is ("STOP " & my sessionID) then return true
                if (URL of demoTab) does not start with (my displayURL & "#") then return true
            on error
                return true
            end try
        end tell
    end repeat
    return false
end shouldStop

-- For rows 2–23 every completed row frees one of the six launch slots.
on launchLimit(firstRow, lastRow, completed)
    set limitRow to firstRow + completed + 5
    if limitRow > lastRow then return lastRow
    return limitRow
end launchLimit

on rowURL(r)
    set target to baseURL & "#session=" & sessionID & "&row=" & r
    if displayURL is not baseURL then set target to target & "&compact=1"
    if r is 24 then set target to target & "&wait=1"
    return target
end rowURL

on launchCommands(chromeBin, firstRow, lastRow)
    set commands to ""
    repeat with r from firstRow to lastRow
        set target to my rowURL(r)
        set commands to commands & quoted form of chromeBin & " --guest --new-window " & quoted form of target & " </dev/null >/dev/null 2>&1 &" & linefeed
    end repeat
    return commands
end launchCommands

on batchSlot(pageTitle, firstRow, lastRow)
    set prefixText to "Address Bars " & sessionID & " "
    if firstRow is 1 then
        if pageTitle starts with (prefixText & "1 ") then return 1
        return 0
    end if
    repeat with r from firstRow to lastRow
        if pageTitle is (prefixText & r) then return r - firstRow + 1
    end repeat
    return 0
end batchSlot

-- The launch URL can identify a row before the player sets its ready title.
on loadingRow(pageURL, firstRow, lastRow)
    repeat with r from firstRow to lastRow
        if pageURL is my rowURL(r) then return r as integer
    end repeat
    return 0
end loadingRow

on openRows(chromeBin, firstRow, lastRow, rowFrames)
    set rowIDs to {}
    repeat (lastRow - firstRow + 1) times
        set end of rowIDs to missing value
    end repeat
    set completed to 0
    set throughRow to firstRow - 1
    set trackedIDs to {}
    set stopping to false
    set guestUnavailable to false
    tell application "Google Chrome" to set oldIDs to get id of windows
    set idlePolls to 0
    repeat while idlePolls < 500
        set beforePoll to completed
        if not stopping and not guestUnavailable then
            set limitRow to my launchLimit(firstRow, lastRow, completed)
            if throughRow < limitRow then
                do shell script my launchCommands(chromeBin, throughRow + 1, limitRow)
                set throughRow to limitRow
            end if
        end if
        delay 0.02
        -- Fetch a list first. Iterating the Chrome specifier directly makes
        -- AppleScript request "item 1 of id of every window" (error -1700).
        tell application "Google Chrome" to set candidates to get id of windows
        repeat with candidate in candidates
            set wID to contents of candidate
            if oldIDs does not contain wID then
                tell application "Google Chrome"
                    try
                        set newWin to window id wID
                        set pageTitle to title of active tab of newWin
                        set slotIndex to my batchSlot(pageTitle, firstRow, throughRow)
                        set didStop to pageTitle is ("STOP " & my sessionID)
                        set rowNumber to 0
                        if slotIndex > 0 then
                            set rowNumber to firstRow + slotIndex - 1
                        else if not didStop and trackedIDs does not contain wID then
                            set rowNumber to my loadingRow(URL of active tab of newWin, firstRow, throughRow)
                        end if
                        if rowNumber > 0 or didStop then
                            set tID to id of active tab of newWin
                            set isGuest to mode of newWin is "incognito"
                            -- A failed page may never set its ready title.
                            if trackedIDs does not contain wID then
                                set end of my tracked to {wID, tID}
                                set end of trackedIDs to wID
                                if isGuest and rowNumber > 1 and not stopping then set bounds of newWin to item rowNumber of rowFrames
                            end if
                        end if
                        -- Only the ready title counts toward the playback handshake.
                        if slotIndex > 0 or didStop then
                            set end of my opened to {wID, tID}
                            set end of oldIDs to wID
                            if not isGuest then set guestUnavailable to true
                            if didStop then
                                set stopping to true
                            else
                                set item slotIndex of rowIDs to wID
                            end if
                            set completed to completed + 1
                            if completed is (throughRow - firstRow + 1) then exit repeat
                        end if
                    on error msg number code
                        if code is not -1728 then error msg number code
                    end try
                end tell
            end if
        end repeat
        if completed is (count rowIDs) then exit repeat
        if completed > beforePoll then
            set idlePolls to 0
        else
            set idlePolls to idlePolls + 1
        end if
        -- Check cancellation even when a page stalls. Collect all launched
        -- tabs, but do not wait for their scripts to load after cancellation.
        if not stopping and idlePolls mod 10 is 0 then set stopping to my shouldStop()
        if (stopping or guestUnavailable) and (count trackedIDs) is (throughRow - firstRow + 1) then exit repeat
    end repeat
    if guestUnavailable then error "Chrome Guest mode is unavailable."
    if stopping then return {}
    if rowIDs contains missing value then
        if my shouldStop() then return {}
        error "Could not open Chrome Guest windows " & firstRow & "–" & lastRow & "."
    end if
    return rowIDs
end openRows

on canCloseRow(pageTitle, pageURL)
    if pageURL starts with (baseURL & "#session=") then return (my loadingRow(pageURL, 1, 24)) > 0
    if pageURL does not start with (displayURL & "#") then return false
    return pageTitle starts with ("Address Bars " & sessionID & " ") or pageTitle is ("STOP " & sessionID)
end canCloseRow

on closeRows()
    if application "Google Chrome" is not running then return
    repeat with pair in my tracked
        set {wID, tID} to contents of pair
        try
            tell application "Google Chrome"
                set pageTab to tab id tID of window id wID
                if my canCloseRow(title of pageTab, URL of pageTab) then close pageTab
            end tell
        end try
    end repeat
end closeRows
