import { labelHelper, updateNodeBounds, getNodeClasses } from './util.js';
import intersect from '../intersect/index.js';
import type { Node, RectOptions } from '../../types.js';
import { createRoundedRectPathD } from './roundedRectPath.js';
import { userNodeOverrides, styles2String } from './handDrawnShapeStyles.js';
import rough from 'roughjs';
import type { D3Selection } from '../../../types.js';
import { handleUndefinedAttr } from '../../../utils.js';
import type { Bounds, Point } from '../../../types.js';

export        /**
        * Creates a rough.js rectangle or rounded rectangle SVG element based on the provided dimensions and corner radii.
        *
        * @param shapeSvg 
        * @param node 
        * @param x 
        * @param y 
        * @param totalWidth 
        * @param totalHeight 
        * @param rx 
        * @param ry 
        * @returns The generated rough.js shape element (SVG element).
        */
       function createRoughRect(
  shapeSvg: any,
  node: Node,
  x: number,
  y: number,
  totalWidth: number,
  totalHeight: number,
  rx: number,
  ry: number
): any {
  const rc = rough.svg(shapeSvg);
  const options = userNodeOverrides(node, {});

  return rx || ry
    ? rc.path(createRoundedRectPathD(x, y, totalWidth, totalHeight, rx || 0), options)
    : rc.rectangle(x, y, totalWidth, totalHeight, options);
}

/**
 * This async function renders a rectangular SVG element for a given node, supporting both standard and hand-drawn styles based on configuration. It calculates dimensions, applies styles, and sets up intersection logic before returning the SVG group.
 *
 * @param parent The parent D3 selection where the shape will be appended
 * @param node The data object containing node properties like dimensions, styles, and look
 * @param options Configuration object for padding and corner radius overrides
 * @returns D3Selection<SVGGraphicsElement>
 */
async function drawRect<T extends SVGGraphicsElement>(
  parent: D3Selection<T>,
  node: Node,
  options: RectOptions
) {
  const { labelStyles, nodeStyles } = styles2String(node);
  node.labelStyle = labelStyles;
  // console.log('IPI labelStyles:', labelStyles);
  const { shapeSvg, bbox } = await labelHelper(parent, node, getNodeClasses(node));

  const totalWidth = Math.max(bbox.width + options.labelPaddingX * 2, node?.width || 0);
  const totalHeight = Math.max(bbox.height + options.labelPaddingY * 2, node?.height || 0);
  const x = -totalWidth / 2;
  const y = -totalHeight / 2;

  // log.info('IPI node = ', node);

  let rect;
  let { rx, ry } = node;
  const { cssStyles } = node;

  //use options rx, ry overrides if present
  if (options?.rx && options.ry) {
    rx = options.rx;
    ry = options.ry;
  }

  if (node.look === 'handDrawn') {
    const roughNode = createRoughRect(shapeSvg, node, x, y, totalWidth, totalHeight, rx, ry);

    rect = shapeSvg.insert(() => roughNode, ':first-child');
    rect.attr('class', 'basic label-container').attr('style', handleUndefinedAttr(cssStyles));
  } else {
    rect = shapeSvg.insert('rect', ':first-child');

    rect
      .attr('class', 'basic label-container')
      .attr('style', nodeStyles)
      .attr('rx', handleUndefinedAttr(rx))
      .attr('ry', handleUndefinedAttr(ry))
      .attr('x', x)
      .attr('y', y)
      .attr('width', totalWidth)
      .attr('height', totalHeight);
  }

  updateNodeBounds(node, rect);

  node.calcIntersect = function (bounds: Bounds, point: Point) {
    return intersect.rect(bounds, point);
  };

  node.intersect = function (point) {
    return intersect.rect(node, point);
  };

  return shapeSvg;
}
