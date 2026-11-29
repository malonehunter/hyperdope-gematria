// ========================= Local Storage ==========================

function saveCalcSettingsLocalStorage(saveDef = false) {
	var calcSetStr = exportCiphersDB(true) // export all ciphers
	if (!saveDef) {
		window.localStorage.setItem('userCalcSettings', calcSetStr);
		displayCalcNotification("Settings were saved!", 1500)
	} else {
		// the defaults snapshot — always overwritten; initCalc() decides when (once per fresh-start load),
		// so a changed default loadout replaces a stale snapshot instead of hiding behind it
		window.localStorage.setItem('defCalcSettings', calcSetStr);
	}
}

function restoreCalcSettingsLocalStorage(silentMode = false) {
	if (window.localStorage.getItem('userCalcSettings') === null) {
		var defSet = window.localStorage.getItem('defCalcSettings') // restore default settings if no user settings found
		if (defSet === null || defSet.length === 0) return // nothing stored (e.g. Load right after a Reset cleared localStorage)
		sItem = "defCalcSettings"
		// restoring the defaults puts the page back in the fresh-start regime: the config default loadout
		// (CALC_CONFIG.defaultEnabledCiphers) applies in initCalc() even when the snapshot predates it,
		// and the snapshot is refreshed
		runOnceRestoreCalcSet = true
	} else {
		sItem = "userCalcSettings" // restore user settings
	}
	var file = window.localStorage.getItem(sItem);

	var calcOpt = file.match(/(?<=calcOptions = )[\s\S]*?\]/m) // array values
	if (calcOpt !== null) {
		calcOptMatch = calcOpt[0].replace(/(\t|  +|\r|\n)/g, "") // remove tabs, consequtive spaces, line breaks
		if (isJsonString(calcOptMatch)) importCalcOptions(JSON.parse(calcOptMatch)) // load user options
	}

	var ciph = file.match(/(?<=cipherList = \[)[\s\S]+/m) // match after "cipherList = [" till end of file, multiple line regex - [\s\S]+
	file = ciph[0].replace(/(\t|  +|\r|\n)/g, "").slice(10,-1) // remove tabs, consequtive spaces, line breaks - "new cipher" at start, last bracket
	ciph = file.split(",new cipher") // split string into array

	var imported = [] // parse every cipher first — one malformed entry aborts the import and keeps the current ciphers
	for (n = 0; n < ciph.length; n++) {
		var c = cipherFromExport(ciph[n].slice(1,-1)) // remove parentheses; parsed as data, never eval'd
		if (c === null) { displayCalcNotification("Cipher import failed: malformed cipher #"+(n+1), 3000); return }
		imported.push(c)
	}
	cipherList = imported; cCat = []; defaultCipherArray = [] // replace previously defined ciphers, categories, default ciphers
	if (typeof mergeBuiltinCiphers === "function") mergeBuiltinCiphers() // a stored blob only knows the ciphers that existed when it was saved: top it up, settle renames (ciphers.js)
	if (typeof applyCipherOrdering === "function") applyCipherOrdering() // and re-apply the menu order — a blob arrives in whatever order it was saved
	document.getElementById("calcOptionsPanel").innerHTML = "" // clear menu panel
	initCalc() // reinit
	updateTables() // update tables
	updateInterfaceColor(true) // update interface color (first run)
	if (userDBlive.length !== 0) { // restore controls if live database is loaded
		$("#queryDBbtn").removeClass("hideValue") // display query button
		$("#clearDBqueryBtn").removeClass("hideValue") // clear button
		$("#unloadDBBtn").removeClass("hideValue") // unload database button
		$("#btn-export-db-query").removeClass("hideValue") // export button
		$("#liveDBOption").addClass("hideValue") // hide "Live Database Mode"
	}

	if (!silentMode) {
		displayCalcNotification("Settings were restored!", 1500)
	}
	return
}

function clearCalcSettingsLocalStorage() {
	if (window.localStorage.getItem('userCalcSettings') === null) {
		window.localStorage.clear() // clear all localStorage
		displayCalcNotification("localStorage was cleared!", 1500)
		return
	}
	window.localStorage.removeItem('userCalcSettings');
	displayCalcNotification("Settings were cleared!", 1500)
	return
}