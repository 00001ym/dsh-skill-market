/**
 * dsh-image-MCP 同步：从 1.3.0 起，Mondo 海报 Skill 改为随 dsh-image-MCP 一起提供，
 * 不再走 skill市场 的单独安装/打包路径。
 *
 * 这里刻意只描述这一个明确的迁移，不扫描 DSH 里其他插件提供的 bundled Skill。
 * skill市场 只负责把 dsh-image-MCP 的这次变化同步到自己的目录、安装和打包入口。
 */
import { MarketError } from './core.js';

export const DSH_IMAGE_MCP_MONDO = Object.freeze({
  skillName: 'qiaomu-mondo-poster-design',
  pluginName: 'dsh-image-MCP',
  packageName: '@local/dsh-image-mcp',
  sinceVersion: '1.3.0',
  tool: 'generate_mondo_poster',
  legacyPackageName: 'dsh-skill-pack-qiaomu-mondo-poster-design',
});

const BUNDLED_WITH = Object.freeze({
  pluginName: DSH_IMAGE_MCP_MONDO.pluginName,
  packageName: DSH_IMAGE_MCP_MONDO.packageName,
  sinceVersion: DSH_IMAGE_MCP_MONDO.sinceVersion,
  tool: DSH_IMAGE_MCP_MONDO.tool,
});

/** 返回该 Skill 随 dsh-image-MCP 提供的信息；其他 Skill 一律返回 null。 */
export function dshImageMcpBundledInfo(skillOrName) {
  const name = typeof skillOrName === 'string'
    ? skillOrName
    : (skillOrName && typeof skillOrName === 'object' ? skillOrName.name : '');
  return name === DSH_IMAGE_MCP_MONDO.skillName ? { ...BUNDLED_WITH } : null;
}

/** 在 /catalog 响应里给 Mondo Skill 加一个 bundledWith 标记，供页面显示和禁用重复安装。 */
export function annotateCatalogWithDshImageMcp(catalog) {
  const skills = Array.isArray(catalog && catalog.skills)
    ? catalog.skills.map((skill) => {
      const bundledWith = dshImageMcpBundledInfo(skill);
      return bundledWith ? { ...skill, bundledWith } : skill;
    })
    : [];
  return { ...catalog, skills };
}

export function dshImageMcpBundledError() {
  const info = DSH_IMAGE_MCP_MONDO;
  return new MarketError(
    'bundled-in-dsh-image-mcp',
    `「${info.skillName}」已经随 ${info.pluginName} ${info.sinceVersion} 内置，不需要再安装或打包。`,
    {
      status: 409,
      next: `直接在新会话里使用它和 ${info.tool} 即可；要启用或更新 ${info.pluginName}，请到 DSH 的「插件」页操作。`,
    },
  );
}

/** 只给旧的 Mondo 相关安装记录打迁移提示；不会把其他内置 Skill 加进已安装列表。 */
export function dshImageMcpMigrationForInstalled(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const info = DSH_IMAGE_MCP_MONDO;
  let migrated = false;
  if (entry.kind === 'plugin') {
    migrated = entry.packageName === info.legacyPackageName
      || entry.slug === `plugin:${info.legacyPackageName}`
      || (Array.isArray(entry.skills) && entry.skills.some((skill) => skill && skill.name === info.skillName));
  } else {
    migrated = entry.skillName === info.skillName || entry.slug === info.skillName;
  }
  if (!migrated) return null;
  return {
    skillName: info.skillName,
    pluginName: info.pluginName,
    packageName: info.packageName,
    sinceVersion: info.sinceVersion,
    tool: info.tool,
  };
}

export function dshImageMcpCollectionSkipNote(skill) {
  const info = DSH_IMAGE_MCP_MONDO;
  const name = skill && skill.name ? skill.name : info.skillName;
  return `合集里的「${name}」已经随 ${info.pluginName} ${info.sinceVersion} 内置，无需重复打包，已跳过。`;
}
