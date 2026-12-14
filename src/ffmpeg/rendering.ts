import {
  CodeSelection,
  EditorLayer,
  EditorProject,
  EncoderProject,
  GitRepo,
  MinimalMedia,
} from '../types';
import { documentDir } from './util/util';

export const currentSessionId = 0;

import {
  createFFmpeg,
  CBProgressCallback,
  LogsProgressCallback,
} from './util/createFFmpeg';

import { genRenderCmd } from './util/genRenderCmd';
import { getTotalTime } from './util/getTotalTime';
import { processUserCode } from './util/processUserCode';
import { parseCommand } from './util/parseCommand';
import fs from 'fs';
import { randomUUID } from 'crypto';
import { syncMedia } from './util/syncMedia';
// import { cloneRepo } from './util/gitClone';
import * as opentenant from 'opentenant-platform';
import { config } from '../config';
import { cloneRepo } from 'git-adapter';
const processCustomCode = (Code: string) => {
  const hasFilterComplex = Code?.search('filter_complex') > -1;
  if (hasFilterComplex) return processUserCode(Code);

  return parseCommand(Code);
};
export interface ExecCMD {
  files: (string | undefined)[];
  encoded: string[];
  outFileId: string;
  outputPath: string;
  execCmd: string[];
  mediaOut: MinimalMedia;
  cb?: CBProgressCallback;
  logs?: LogsProgressCallback;
  projectData: EditorProject;
  totalTime: number;
  ffmpeg: Awaited<ReturnType<typeof createFFmpeg>>;
  assignedMedias: { [key: string]: string };
  RENDER_ID: string;
}
export const execEncode = async (cmd: ExecCMD): Promise<string> => {
  try {
    fs.mkdirSync(`${documentDir()}/${cmd.RENDER_ID}`, {
      recursive: true,
    });
  } catch (err) {
    console.error(err);
  }
  try {
    const execCode =
      cmd.projectData?.editor?.selectedCode === CodeSelection.custom &&
      typeof cmd.projectData.editor.code === 'string'
        ? processCustomCode(cmd.projectData.editor.code)
        : cmd.execCmd;

    const env = cmd.assignedMedias;
    const tokens =
      typeof execCode === 'string' ? parseCommand(execCode) : execCode;

    const substituted = tokens.map((arg) => {
      const s = String(arg);
      return s.startsWith('$') ? (env[s.slice(1)] ?? s) : s;
    });

    const cmdProcessed: string[] = [];
    for (const arg of substituted) {
      if (arg === '-i') {
        cmdProcessed.push('-protocol_whitelist');
        cmdProcessed.push('file');
      }
      cmdProcessed.push(arg);
    }
    env.RENDER_ID = cmd.RENDER_ID;
    const repoDir = `${documentDir()}/${cmd.RENDER_ID}/repo`;
    if (fs.existsSync(repoDir)) env.WORKSPACE_DIR = repoDir;
    const exec = cmd.ffmpeg.exec(cmdProcessed, env);
    // console.info('processing', exec);
    const code = await exec;
    if (code !== 0 && code !== undefined) {
      throw new Error(`ffmpeg exited with code ${code}`);
    }
    // console.info('after exec', exec, outFileId);
    const url = `${documentDir()}/${cmd.outFileId}`;
    cmd.mediaOut.filePath = url;
    const stats = fs.statSync(cmd.outputPath);
    cmd.mediaOut.size = stats?.size;
    return cmd.outputPath;
  } catch (err) {
    console.error('encodeProject error', err);
    throw err;
  }
};

export const encodeProject = async (
  projectData: EditorProject,
  layers: EditorLayer[],
  isPrerender?: boolean,
  cb?: CBProgressCallback,
  logs?: LogsProgressCallback,
  RENDER_ID?: string,
): Promise<MinimalMedia> => {
  try {
    if (!RENDER_ID) RENDER_ID = projectData.id;

    const newMediaId = randomUUID().toString();
    const cmd: ReturnType<typeof genRenderCmd> & {
      mediaOut?: MinimalMedia;
      cb?: CBProgressCallback;
      logs?: LogsProgressCallback;
      totalTime?: number;
      ffmpeg?: Awaited<ReturnType<typeof createFFmpeg>>;
    } = genRenderCmd(projectData, layers, newMediaId, RENDER_ID);
    const files = cmd.files.filter((i) => i !== '-i');

    // console.info('encodeProject', projectData, layers, isPrerender, cmd);

    const encoded = await Promise.all(
      cmd.medias.map((media: EncoderProject) =>
        syncMedia(media, RENDER_ID as string),
      ),
    );
    const totalTimeInitial = layers?.length ? getTotalTime(layers) : 0;
    const totalMultiplier = 10000;
    const totalTime = totalTimeInitial * totalMultiplier;
    const totalTimePercent = totalTime / 100;
    const ffmpeg = await createFFmpeg(({ time }) => {
      if (!cb) return;
      const progress2 = parseFloat(
        (time / totalMultiplier / totalTimePercent).toFixed(2),
      );
      cb({ time, progress: progress2 });
    }, logs);
    cmd.files = files;
    const nmedia: MinimalMedia = {
      id: newMediaId,
      duration: totalTimeInitial,
      filename: cmd.outFileId as string,
      width: projectData.editor.width,
      height: projectData.editor.height,
      userId: projectData.userId,
      title: `${projectData.title}_${new Date().toLocaleString()}`,
    };
    cmd.encoded = encoded;
    cmd.ffmpeg = ffmpeg;
    cmd.mediaOut = nmedia;
    cmd.cb = cb;
    cmd.logs = logs;
    cmd.totalTime = totalTimeInitial;

    try {
      const media = await execEncode(cmd as ExecCMD);

      nmedia.filePath = media;
    } catch (err) {
      console.error('execEncode error', JSON.stringify(err));
      throw err;
    }

    return nmedia;
  } catch (err) {
    console.error('encodeproject error', err);
    throw err;
  }
};

export const encodeProjectWithGit = async (
  projectData: EditorProject,
  layers: EditorLayer[],
  isPrerender?: boolean,
  cb?: CBProgressCallback,
  logs?: LogsProgressCallback,
  RENDER_ID?: string,
  userId?: string,
): Promise<MinimalMedia> => {
  let gitSource: opentenant.CreatePipelineDTO | undefined | GitRepo;
  const projectGitConfig = projectData?.editor?.gitRepo;

  try {
    // const otConfig = new opentenant.Configuration({
    //   basePath: config.platformHost,
    //   accessToken: config.platformAccessToken,
    // });

    // const otClient = new opentenant.ValidatorApi(otConfig);
    try {
      if (projectGitConfig) {
        (
          await fetch(
            `https://${projectGitConfig.platform}.com/${projectGitConfig.repoFullName}`,
            { method: 'HEAD' },
          )
        ).status === 200;
        gitSource = projectGitConfig;
      }
    } catch (err) {
      console.error('error on fetching repo', projectGitConfig, err);
    }

    if (!gitSource) {
      const gitSourceParams = {
        projectId: projectData.id,
        userId: userId || projectData.userId,
      };
      console.info({ gitSourceParams });
      // gitSource = (await otClient.validatorControllerGetPipeline(gitSourceParams)) as unknown as opentenant.CreatePipelineDTO;
      gitSource = (await (
        await fetch(
          `${config.platformHost}/validator/pipeline/${gitSourceParams.projectId}/${gitSourceParams.userId}`,
        )
      ).json()) as opentenant.CreatePipelineDTO;
      console.info({ gitSource });
    }
  } catch (err) {
    console.error('git init error', err);
  }

  if (!gitSource) {
    return encodeProject(projectData, layers, isPrerender, cb, logs, RENDER_ID);
  }

  if (!RENDER_ID) RENDER_ID = projectData.id;
  const ref = projectGitConfig?.ref || gitSource.ref;
  const { path: codePath, platform, repoFullName } = gitSource;
  const url = `https://${platform}.com/${repoFullName}`;
  const repoDir = `${documentDir()}/${RENDER_ID}`;

  await cloneRepo({
    url,
    ref,
    dest: repoDir,
    platform,
    tokens: {
      gitlabComToken: config.git.gitlabcomhttpsToken,
      githubToken: config.git.githubHttpsToken,
    },
  });

  const code = fs.readFileSync(`${repoDir}/${codePath}`, 'utf8');

  return encodeProject(
    {
      ...projectData,
      editor: {
        ...projectData.editor,
        code,
        selectedCode: CodeSelection.custom,
      },
    },
    layers,
    isPrerender,
    cb,
    logs,
    RENDER_ID,
  );
};
