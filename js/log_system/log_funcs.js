/**
author: Azornes
title: AzLogs
version: 1.5.6
description: Logging Initializator

Features:
log_funcs - Centralization of logger initialization
Eliminates repetitive logger initialization code in each module
*/

import { logger } from "./logger.js";
/**
 * Creates a logger object for a module with predefined methods
 * @param {string} moduleName - Module name
 * @returns {Logger} Object with logging methods
 */
export function createModuleLogger(moduleName) {
    return {
        debug: (...args) => logger.debug(moduleName, ...args),
        info: (...args) => logger.info(moduleName, ...args),
        warn: (...args) => logger.warn(moduleName, ...args),
        error: (...args) => logger.error(moduleName, ...args),
        exception: (...args) => logger.exception(moduleName, ...args),
        fatal: (...args) => logger.fatal(moduleName, ...args)
    };
}
