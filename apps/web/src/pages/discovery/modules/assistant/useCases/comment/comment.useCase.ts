import { err, Exception, type Result } from "@prumod/shared/model";
import type { PlaceCatalogue } from "@prumod/shared/places";
import type { ActionContext } from "../../../../../../shared/actions/actions.js";
import type { Company } from "../../../../../../shared/modules/company/company.js";
import {
  RadiusFilter,
  type FindLotesUseCase,
} from "../../../../../../shared/modules/discovery/discovery.js";
import { sinkOf } from "../contextSink.js";
import { ContextItem, type ContextTargets } from "../../domain/ContextItem.entity.js";
import type { InvalidContextText } from "../../domain/exceptions/invalidContextText.exception.js";
import type { ContextItemRepository } from "../../repos/contextItem/contextItem.repository.js";
import type { ContextActionContext } from "../requestContextItems.js";
import type { CommentInputDto } from "../commentInput.js";

export class CommentTargetNotFound extends Exception("CommentTargetNotFound")<{
  message: string;
  readonly kind: ContextTargets["kind"];
}> {
  constructor(kind: ContextTargets["kind"], count: number) {
    const names = kind === "lotes" ? "lotes" : "locais";

    super({
      message:
        count === 1
          ? `Um dos ${names} indicados não existe.`
          : `${count} dos ${names} indicados não existem.`,
      kind,
    });
  }
}

export class CommentTargetOutsideRadius extends Exception("CommentTargetOutsideRadius")<{
  message: string;
  readonly ids: readonly string[];
}> {
  constructor(ids: readonly string[]) {
    super({ message: `Fora do raio da empresa: ${ids.join(", ")}.`, ids });
  }
}

export type CommentException =
  | InvalidContextText
  | CommentTargetNotFound
  | CommentTargetOutsideRadius;

export class CommentUseCase {
  constructor(
    private readonly dependencies: {
      contexts: ContextItemRepository;
      findLotes: FindLotesUseCase;
      places: PlaceCatalogue;
      newId: () => string;
    },
  ) {}

  async execute(
    context: ContextActionContext<Company>,
    input: CommentInputDto,
  ): Promise<Result<ContextItem, CommentException>> {
    const comment = await this.prepare(context, input);

    if (!comment.isOk) return comment;

    await sinkOf(context, this.dependencies.contexts).add(comment.value);

    return comment;
  }

  async prepare(
    context: ActionContext<Company>,
    input: CommentInputDto,
  ): Promise<Result<ContextItem, CommentException>> {
    const targets: ContextTargets =
      input.loteIds === undefined
        ? { kind: "places", ids: [...new Set(input.placeIds)] }
        : { kind: "lotes", ids: [...new Set(input.loteIds)] };

    const refusal = await this.refusalOf(context, targets);

    if (refusal !== undefined) return err(refusal);

    return ContextItem.comment({
      id: this.dependencies.newId(),
      companyId: context.company.id,
      ownerUserId: context.actor.userId,
      author: context.actor.kind,
      text: input.text,
      targets,
      now: context.now,
    });
  }

  private async refusalOf(context: ActionContext<Company>, targets: ContextTargets) {
    if (targets.kind === "places") return this.placesRefusalOf(context, targets.ids);

    const { found, unknown } = (
      await this.dependencies.findLotes.execute(context, targets.ids)
    ).match({ ok: (value) => value, err: (error: never) => error });

    if (unknown.length > 0) return new CommentTargetNotFound("lotes", unknown.length);

    const outside = found.filter((lote) => !lote.insideRadius).map((lote) => lote.id);

    return outside.length > 0 ? new CommentTargetOutsideRadius(outside) : undefined;
  }

  private placesRefusalOf(context: ActionContext<Company>, ids: readonly string[]) {
    const { places } = this.dependencies;
    const unknown = ids.filter((id) => places.get(id) === undefined);

    if (unknown.length > 0) return new CommentTargetNotFound("places", unknown.length);

    const radius = new RadiusFilter(context.company, places);
    const outside = ids.filter((id) => !radius.admitsPlace(id));

    return outside.length > 0 ? new CommentTargetOutsideRadius(outside) : undefined;
  }
}
